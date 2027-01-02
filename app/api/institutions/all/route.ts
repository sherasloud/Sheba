import { db } from '@/lib/db'
import { institutions } from '@/lib/db/schema'
import { NextResponse } from 'next/server'

export async function GET() {
  try {
    // Database থেকে সব institutions fetch করছি
    // Public list, so the manager's phone number is left out
    const allInstitutions = await db.query.institutions.findMany({ columns: { managerPhone: false } })

    // Type wise group করছি
    const grouped = {
      schools: allInstitutions.filter(inst => inst.type === 'school'),
      colleges: allInstitutions.filter(inst => inst.type === 'college'),
      universities: allInstitutions.filter(inst => inst.type === 'university'),
    }

    return NextResponse.json({
      success: true,
      institutions: grouped,
    })
  } catch (error) {
    console.error('[v0] Error fetching all institutions:', error)
    return NextResponse.json(
      { error: 'Failed to fetch institutions', success: false },
      { status: 500 }
    )
  }
}
