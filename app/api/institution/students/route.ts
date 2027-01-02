import { db } from '@/lib/db'
import { classes, institutions, students } from '@/lib/db/schema'
import { eq } from 'drizzle-orm'
import { NextRequest, NextResponse } from 'next/server'
import { ownerOrAdminOnly } from '@/lib/auth/guards'

export async function GET(request: NextRequest) {
  try {
    const classId = request.nextUrl.searchParams.get('classId')

    if (!classId) {
      return NextResponse.json({ error: 'Class ID required' }, { status: 400 })
    }

    const schoolClass = await db.query.classes.findFirst({ where: eq(classes.id, classId) })
    // Only the school's own manager may see its students
    const school = await db.query.institutions.findFirst({ where: eq(institutions.id, schoolClass?.institutionId ?? '') })
    const denied = ownerOrAdminOnly(request, school?.managerPhone)
    if (denied) return denied

    const classStudents = await db.query.students.findMany({
      where: eq(students.classId, classId),
    })

    return NextResponse.json({ students: classStudents })
  } catch (error) {
    console.error('[v0] Failed to fetch students:', error)
    return NextResponse.json({ error: 'Failed to fetch students' }, { status: 500 })
  }
}
