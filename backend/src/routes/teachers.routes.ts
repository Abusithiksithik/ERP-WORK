import { Router, Response } from 'express';
import { query } from '../config/db';
import { authenticate, authorize, AuthRequest } from '../middleware/auth';

const router = Router();
router.use(authenticate);
const admin = authorize('super_admin', 'admin');

const cleanIds = (value: unknown): number[] => Array.isArray(value)
  ? [...new Set(value.map(Number).filter(n => Number.isInteger(n) && n > 0))]
  : [];

const validate = (body: any): string | null => {
  if (!String(body.teacher_name || '').trim()) return 'Teacher name is required';
  if (!/^\d{10}$/.test(String(body.mobile || '').replace(/\D/g, ''))) return 'Enter a valid 10-digit mobile number';
  if (body.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(body.email))) return 'Enter a valid email address';
  const exp = Number(body.experience_years ?? 0);
  if (!Number.isFinite(exp) || exp < 0 || exp > 60) return 'Enter valid experience in years';
  return null;
};

router.get('/', async (req: AuthRequest, res: Response) => {
  try {
    const { search, status, course_id, batch_id } = req.query;
    const params: unknown[] = [];
    let sql = `SELECT t.*,
      COALESCE((SELECT json_agg(json_build_object('id', c.id, 'course_name', c.course_name))
        FROM courses c WHERE t.course_ids @> to_jsonb(ARRAY[c.id]::int[])), '[]'::json) AS courses,
      COALESCE((SELECT json_agg(json_build_object('id', b.id, 'batch_name', b.batch_name))
        FROM batches b WHERE t.batch_ids @> to_jsonb(ARRAY[b.id]::int[])), '[]'::json) AS batches
      FROM teachers t WHERE 1=1`;
    if (search) { params.push(`%${String(search).trim()}%`); sql += ` AND (t.teacher_name ILIKE $${params.length} OR t.mobile ILIKE $${params.length} OR COALESCE(t.teacher_code,'') ILIKE $${params.length})`; }
    if (status && status !== 'all') { params.push(status); sql += ` AND t.status=$${params.length}`; }
    if (course_id) { params.push(Number(course_id)); sql += ` AND t.course_ids @> to_jsonb(ARRAY[$${params.length}::int])`; }
    if (batch_id) { params.push(Number(batch_id)); sql += ` AND t.batch_ids @> to_jsonb(ARRAY[$${params.length}::int])`; }
    sql += ' ORDER BY t.teacher_name';
    const result = await query(sql, params);
    res.json({ success: true, data: result.rows });
  } catch (err) {
    console.error('GET /teachers error:', err);
    res.status(500).json({ success: false, message: 'Unable to load teachers' });
  }
});

router.post('/', admin, async (req: AuthRequest, res: Response) => {
  try {
    const error = validate(req.body);
    if (error) { res.status(400).json({ success: false, message: error }); return; }
    const b = req.body;
    const result = await query(
      `INSERT INTO teachers (teacher_name,mobile,email,joining_date,qualification,designation,employment_type,experience_years,course_ids,batch_ids,subjects,status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10::jsonb,$11,$12)
       RETURNING *`,
      [String(b.teacher_name).trim(), String(b.mobile).replace(/\D/g,''), b.email || null, b.joining_date || null,
       b.qualification || null, b.designation || 'Lecturer', b.employment_type || 'Full-time',
       Number(b.experience_years || 0), JSON.stringify(cleanIds(b.course_ids)), JSON.stringify(cleanIds(b.batch_ids)),
       b.subjects || null, b.status === 'inactive' ? 'inactive' : 'active']
    );
    const teacher = result.rows[0];
    const code = `TCH${String(teacher.id).padStart(4,'0')}`;
    const updated = await query('UPDATE teachers SET teacher_code=$1 WHERE id=$2 RETURNING *',[code,teacher.id]);
    res.status(201).json({ success: true, data: updated.rows[0] });
  } catch (err: any) {
    console.error('POST /teachers error:', err);
    res.status(err.code === '23505' ? 409 : 500).json({ success: false, message: err.code === '23505' ? 'A teacher with these details already exists' : 'Unable to save teacher' });
  }
});

router.put('/:id', admin, async (req: AuthRequest, res: Response) => {
  try {
    const error = validate(req.body);
    if (error) { res.status(400).json({ success: false, message: error }); return; }
    const b = req.body;
    const result = await query(
      `UPDATE teachers SET teacher_name=$1,mobile=$2,email=$3,joining_date=$4,qualification=$5,designation=$6,
       employment_type=$7,experience_years=$8,course_ids=$9::jsonb,batch_ids=$10::jsonb,subjects=$11,status=$12,updated_at=NOW()
       WHERE id=$13 RETURNING *`,
      [String(b.teacher_name).trim(), String(b.mobile).replace(/\D/g,''), b.email || null, b.joining_date || null,
       b.qualification || null, b.designation || 'Lecturer', b.employment_type || 'Full-time',
       Number(b.experience_years || 0), JSON.stringify(cleanIds(b.course_ids)), JSON.stringify(cleanIds(b.batch_ids)),
       b.subjects || null, b.status === 'inactive' ? 'inactive' : 'active', req.params.id]
    );
    if (!result.rows.length) { res.status(404).json({ success: false, message: 'Teacher not found' }); return; }
    res.json({ success: true, data: result.rows[0] });
  } catch (err: any) {
    console.error('PUT /teachers error:', err);
    res.status(err.code === '23505' ? 409 : 500).json({ success: false, message: 'Unable to update teacher' });
  }
});

router.patch('/:id/status', admin, async (req: AuthRequest, res: Response) => {
  try {
    const status = req.body.status === 'inactive' ? 'inactive' : 'active';
    const result = await query('UPDATE teachers SET status=$1,updated_at=NOW() WHERE id=$2 RETURNING *',[status,req.params.id]);
    if (!result.rows.length) { res.status(404).json({ success: false, message: 'Teacher not found' }); return; }
    res.json({ success: true, data: result.rows[0] });
  } catch (err) {
    console.error('PATCH /teachers/:id/status error:', err);
    res.status(500).json({ success: false, message: 'Unable to update teacher status' });
  }
});

export default router;
