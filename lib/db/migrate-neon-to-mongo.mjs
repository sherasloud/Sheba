import { createHash } from 'node:crypto'
import { Client } from 'pg'
import { Decimal128, Long, MongoClient, ServerApiVersion } from 'mongodb'

const apply = process.argv.includes('--apply')
const sourceUrl = process.env.NEON_SOURCE_DATABASE_URL
const mongoUrl = process.env.MONGODB_URI

if (!sourceUrl || !mongoUrl) {
  throw new Error('NEON_SOURCE_DATABASE_URL and MONGODB_URI must be configured')
}

const verifiedSourceUrl = new URL(sourceUrl)
verifiedSourceUrl.searchParams.set('sslmode', 'verify-full')
const source = new Client({ connectionString: verifiedSourceUrl.toString() })
const mongo = new MongoClient(mongoUrl, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  },
})

function quoteIdentifier(value) {
  return `"${value.replaceAll('"', '""')}"`
}

function bsonType(column) {
  const types = {
    'ARRAY': 'array',
    'USER-DEFINED': column.udt_name === 'uuid' ? 'string' : null,
    'bigint': ['int', 'long'],
    'boolean': 'bool',
    'bytea': 'binData',
    'character': 'string',
    'character varying': 'string',
    'date': 'date',
    'double precision': 'double',
    'integer': 'int',
    'json': ['object', 'array', 'string', 'int', 'long', 'double', 'decimal', 'bool', 'null'],
    'jsonb': ['object', 'array', 'string', 'int', 'long', 'double', 'decimal', 'bool', 'null'],
    'numeric': 'decimal',
    'real': 'double',
    'smallint': 'int',
    'text': 'string',
    'time without time zone': 'string',
    'time with time zone': 'string',
    'timestamp without time zone': 'date',
    'timestamp with time zone': 'date',
    'uuid': 'string',
  }
  const type = types[column.data_type]
  if (!type) {
    throw new Error(`Unsupported source type ${column.data_type} for ${column.table_name}.${column.column_name}`)
  }
  const values = Array.isArray(type) ? [...type] : [type]
  if (column.is_nullable === 'YES' && !values.includes('null')) values.push('null')
  return values.length === 1 ? values[0] : values
}

function convertValue(value, column) {
  if (value === null || value === undefined) return value
  if (column.data_type === 'bigint') return Long.fromString(BigInt(value).toString())
  if (column.data_type === 'numeric') return Decimal128.fromString(value.toString())
  if (column.data_type === 'timestamp without time zone' && !(value instanceof Date)) {
    return new Date(`${value}Z`)
  }
  return value
}

function stable(value) {
  if (value instanceof Date) return `{"$date":${JSON.stringify(value.toISOString())}}`
  if (value?._bsontype === 'Long') return `{"$integer":${JSON.stringify(value.toString())}}`
  if (typeof value === 'number' && Number.isSafeInteger(value)) return `{"$integer":${JSON.stringify(BigInt(value).toString())}}`
  if (value?._bsontype === 'Decimal128') return `{"$decimal":${JSON.stringify(value.toString())}}`
  if (Buffer.isBuffer(value)) return `{"$binary":${JSON.stringify(value.toString('base64'))}}`
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stable(value[key])}`).join(',')}}`
  }
  return JSON.stringify(value)
}

function digest(documents) {
  const hash = createHash('sha256')
  for (const document of [...documents].sort((a, b) => stable(a._id).localeCompare(stable(b._id)))) {
    hash.update(stable(document))
    hash.update('\n')
  }
  return hash.digest('hex')
}

function schemaFor(columns, primaryKey) {
  const properties = { _id: { bsonType: bsonType(primaryKey) } }
  const required = ['_id']
  for (const column of columns) {
    properties[column.column_name] = { bsonType: bsonType(column) }
    if (column.is_nullable === 'NO') required.push(column.column_name)
  }
  return {
    $jsonSchema: {
      bsonType: 'object',
      additionalProperties: false,
      required,
      properties,
    },
  }
}

async function getSourceTables() {
  const [columnsResult, constraintsResult] = await Promise.all([
    source.query(
      `SELECT table_name, column_name, data_type, udt_name, is_nullable, ordinal_position
       FROM information_schema.columns
       WHERE table_schema = 'public'
       ORDER BY table_name, ordinal_position`,
    ),
    source.query(
      `SELECT tc.table_name, tc.constraint_name, tc.constraint_type,
              kcu.column_name, kcu.ordinal_position
       FROM information_schema.table_constraints tc
       JOIN information_schema.key_column_usage kcu
         ON tc.constraint_catalog = kcu.constraint_catalog
        AND tc.constraint_schema = kcu.constraint_schema
        AND tc.constraint_name = kcu.constraint_name
        AND tc.table_schema = kcu.table_schema
        AND tc.table_name = kcu.table_name
       WHERE tc.table_schema = 'public'
         AND tc.constraint_type IN ('PRIMARY KEY', 'UNIQUE', 'FOREIGN KEY')
       ORDER BY tc.table_name, tc.constraint_type, tc.constraint_name, kcu.ordinal_position`,
    ),
  ])

  const tables = new Map()
  for (const column of columnsResult.rows) {
    if (!tables.has(column.table_name)) tables.set(column.table_name, { columns: [], constraints: [] })
    tables.get(column.table_name).columns.push(column)
  }
  const constraints = new Map()
  for (const row of constraintsResult.rows) {
    const key = `${row.table_name}:${row.constraint_name}`
    if (!constraints.has(key)) {
      constraints.set(key, {
        table_name: row.table_name,
        constraint_name: row.constraint_name,
        constraint_type: row.constraint_type,
        columns: [],
      })
    }
    constraints.get(key).columns.push(row.column_name)
  }
  for (const constraint of constraints.values()) {
    tables.get(constraint.table_name)?.constraints.push(constraint)
  }

  for (const [name, table] of tables) {
    const keys = table.constraints.filter((constraint) => constraint.constraint_type === 'PRIMARY KEY')
    if (keys.length !== 1 || keys[0].columns.length !== 1) {
      throw new Error(`Expected a single-column primary key on public.${name}; refusing an unsafe copy`)
    }
    table.primaryKey = table.columns.find((column) => column.column_name === keys[0].columns[0])
    if (!table.primaryKey) throw new Error(`Primary key column is missing for public.${name}`)
  }
  return tables
}

async function createCollectionAndIndexes(db, name, table) {
  const validator = schemaFor(table.columns, table.primaryKey)
  const existing = await db.listCollections({ name }, { nameOnly: false }).next()
  if (!existing) {
    await db.createCollection(name, {
      validator,
      validationLevel: 'strict',
      validationAction: 'error',
    })
  } else if (stable(existing.options?.validator) !== stable(validator)) {
    throw new Error(`Existing collection ${name} has a different validator; refusing to alter it with this database role.`)
  }

  const collection = db.collection(name)
  for (const constraint of table.constraints) {
    const keys = Object.fromEntries(constraint.columns.map((column) => [column, 1]))
    const unique = constraint.constraint_type === 'PRIMARY KEY' || constraint.constraint_type === 'UNIQUE'
    const prefix = unique ? 'uq' : 'fk'
    const indexName = `${prefix}_${constraint.constraint_name}`.slice(0, 120)
    await collection.createIndex(keys, { unique, name: indexName })
  }
  const queryIndexes = {
    transactions: [{ key: { phonenumber: 1, createdAt: -1 }, name: 'idx_transactions_phone_createdAt' }],
    notifications: [{ key: { phonenumber: 1, createdAt: -1 }, name: 'idx_notifications_phone_createdAt' }],
  }
  for (const index of queryIndexes[name] ?? []) {
    await collection.createIndex(index.key, { name: index.name })
  }
  return collection
}

async function readSourceDocuments(tableName, table) {
  const primaryKey = quoteIdentifier(table.primaryKey.column_name)
  const result = await source.query(`SELECT * FROM public.${quoteIdentifier(tableName)} ORDER BY ${primaryKey}`)
  return result.rows.map((row) => {
    const document = { _id: convertValue(row[table.primaryKey.column_name], table.primaryKey) }
    for (const column of table.columns) {
      document[column.column_name] = convertValue(row[column.column_name], column)
    }
    return document
  })
}

function validationIssues(error) {
  const issues = []
  const visit = (node) => {
    if (Array.isArray(node)) {
      for (const item of node) visit(item)
      return
    }
    if (!node || typeof node !== 'object') return

    const issue = {}
    if (typeof node.propertyName === 'string') issue.property = node.propertyName
    if (typeof node.operatorName === 'string') issue.rule = node.operatorName
    if (typeof node.reason === 'string') issue.reason = node.reason
    if (Array.isArray(node.missingProperties)) issue.missing = node.missingProperties
    if (Object.keys(issue).length) issues.push(issue)

    for (const key of ['details', 'schemaRulesNotSatisfied', 'propertiesNotSatisfied', 'itemsNotSatisfied']) {
      if (node[key]) visit(node[key])
    }
  }
  visit(error?.errInfo?.details)
  return issues
}

async function main() {
  await source.connect()
  await source.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY')
  await mongo.connect()

  const db = mongo.db('sheba')
  const tables = await getSourceTables()
  const summary = []
  let sourceTotal = 0
  let targetTotal = 0

  for (const [name, table] of tables) {
    schemaFor(table.columns, table.primaryKey)
    const countResult = await source.query(`SELECT count(*)::bigint AS count FROM public.${quoteIdentifier(name)}`)
    const expectedCount = Number(countResult.rows[0].count)
    const collection = apply ? await createCollectionAndIndexes(db, name, table) : db.collection(name)
    const targetCount = await collection.countDocuments()
    sourceTotal += expectedCount
    targetTotal += targetCount

    if (apply) {
      const sourceDocuments = await readSourceDocuments(name, table)
      for (const document of sourceDocuments) {
        const existing = await collection.findOne({ _id: document._id })
        if (existing) {
          if (stable(existing) !== stable(document)) {
            throw new Error(`Target conflict in ${name}; source and target differ. No target document was overwritten.`)
          }
          await collection.replaceOne({ _id: document._id }, document)
          continue
        }
        try {
          await collection.insertOne(document)
        } catch (error) {
          if (error.code === 121) {
            const issues = validationIssues(error)
            throw new Error(`Mongo schema rejected a source document in ${name}: ${JSON.stringify(issues)}`)
          }
          throw new Error(`Mongo write failed for ${name}: ${error.codeName ?? error.name}`)
        }
      }
      const targetDocuments = await collection.find({}).toArray()
      const copiedCount = targetDocuments.length
      if (copiedCount !== expectedCount || digest(sourceDocuments) !== digest(targetDocuments)) {
        throw new Error(`Integrity check failed for ${name}; expected ${expectedCount} source documents and matching content.`)
      }
      targetTotal += copiedCount - targetCount
      summary.push({ table: name, sourceCount: expectedCount, targetCount: copiedCount, verified: true })
    } else {
      summary.push({ table: name, sourceCount: expectedCount, existingTargetCount: targetCount })
    }
  }

  if (apply && sourceTotal !== targetTotal) {
    throw new Error(`Overall count mismatch: source ${sourceTotal}, target ${targetTotal}`)
  }

  console.log(JSON.stringify({ mode: apply ? 'apply' : 'dry-run', database: 'sheba', sourceRecordCount: sourceTotal, targetRecordCount: apply ? targetTotal : undefined, tables: summary }, null, 2))
  await source.query('COMMIT')
}

main()
  .catch(async (error) => {
    try { await source.query('ROLLBACK') } catch {}
    console.error(error.message)
    process.exitCode = 1
  })
  .finally(async () => {
    await source.end().catch(() => {})
    await mongo.close().catch(() => {})
  })
