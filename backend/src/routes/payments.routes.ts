import { Router, Response } from 'express';
import { pool, query } from '../config/db';
import { authenticate, authorize, AuthRequest } from '../middleware/auth';

const router = Router();
router.use(authenticate);

// GET /api/payments
router.get('/', authorize('super_admin', 'admin', 'incharge'), async (req: AuthRequest, res: Response) => {
  try {
    const { student_id, status, start_date, end_date } = req.query;
    let q = `
      SELECT
        p.*,
        s.full_name      AS student_name,
        s.student_id     AS student_code,
        u.full_name      AS recorded_by_name,
        pm.method_type,
        c.course_name,
        cc.category_name,
        e.total_fee,
        COALESCE(e.discount, 0) AS enrollment_discount,
        COALESCE(
          (SELECT SUM(p2.amount) FROM payments p2
           WHERE p2.enrollment_id = p.enrollment_id AND p2.status = 'verified'), 0
        ) AS total_paid_for_enrollment,
        GREATEST(
          COALESCE(e.total_fee, 0) - COALESCE(e.discount, 0) -
          COALESCE(
            (SELECT SUM(p2.amount) FROM payments p2
             WHERE p2.enrollment_id = p.enrollment_id AND p2.status = 'verified'), 0
          ), 0
        ) AS balance_amount
      FROM payments p
      LEFT JOIN students s         ON s.id  = p.student_id
      LEFT JOIN payment_methods pm ON pm.id = p.payment_method_id
      LEFT JOIN users u            ON u.id = p.verified_by
      LEFT JOIN enrollments e      ON e.id  = p.enrollment_id
      LEFT JOIN courses c          ON c.id  = e.course_id
      LEFT JOIN course_categories cc ON cc.id = c.category_id
      WHERE 1=1`;
    const params: unknown[] = [];
    if (student_id)  { params.push(student_id);  q += ` AND p.student_id=$${params.length}`;    }
    if (status)      { params.push(status);       q += ` AND p.status=$${params.length}`;        }
    if (start_date)  { params.push(start_date);   q += ` AND p.payment_date>=$${params.length}`; }
    if (end_date)    { params.push(end_date);     q += ` AND p.payment_date<=$${params.length}`; }
    q += ' ORDER BY p.created_at DESC';
    const result = await query(q, params);
    res.json({ success: true, data: result.rows });
  } catch (err) {
    console.error('GET /payments error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// GET /api/payments/overall-history — unified tuition, uniform, hostel and exam history.
router.get('/overall-history', authorize('super_admin', 'admin', 'incharge'), async (_req: AuthRequest, res: Response) => {
  try {
    const result = await query(`
      SELECT * FROM (
        SELECT p.id, 'payment' AS source, p.student_id, p.enrollment_id, p.payment_method_id, NULL::int AS hostel_record_id, NULL::int AS period_id, NULL::int AS exam_fee_record_id, s.full_name AS student_name, s.student_id AS student_code,
               p.payment_date, COALESCE(p.payment_type, 'course_fee') AS fee_type, p.amount,
               COALESCE(pm.method_type, 'cash') AS payment_method,
               p.transaction_reference AS reference, u.full_name AS recorded_by_name, p.status
        FROM payments p
        JOIN students s ON s.id=p.student_id
        LEFT JOIN payment_methods pm ON pm.id=p.payment_method_id
        LEFT JOIN users u ON u.id=p.verified_by
        WHERE p.status='verified'
        UNION ALL
        SELECT hp.id, 'hostel' AS source, s.id AS student_id, NULL::int AS enrollment_id, NULL::int AS payment_method_id, hp.hostel_record_id, hp.period_id, NULL::int AS exam_fee_record_id, s.full_name, s.student_id,
               hp.payment_date, 'hostel' AS fee_type, hp.amount,
               COALESCE(hp.payment_method, 'cash') AS payment_method,
               hp.reference, u.full_name AS recorded_by_name, 'verified' AS status
        FROM hostel_payments hp
        JOIN hostel_records hr ON hr.id=hp.hostel_record_id
        JOIN students s ON s.id=hr.student_id
        LEFT JOIN users u ON u.id=hp.recorded_by
        UNION ALL
        SELECT efp.id, 'exam' AS source, s.id AS student_id, NULL::int AS enrollment_id, NULL::int AS payment_method_id, NULL::int AS hostel_record_id, NULL::int AS period_id, efp.exam_fee_record_id, s.full_name, s.student_id,
               efp.payment_date, 'exam' AS fee_type, efp.amount,
               COALESCE(efp.payment_method, 'cash') AS payment_method,
               efp.reference, u.full_name AS recorded_by_name, 'verified' AS status
        FROM exam_fee_payments efp
        JOIN students s ON s.id=efp.student_id
        LEFT JOIN users u ON u.id=efp.recorded_by
      ) history
      ORDER BY payment_date DESC, id DESC
    `);
    res.json({ success: true, data: result.rows });
  } catch (err) {
    console.error('GET /payments/overall-history error:', err);
    res.status(500).json({ success: false, message: 'Unable to load overall payment history' });
  }
});

// POST /api/payments — manual admin entry, auto-verified.
// Enrollment row locking prevents concurrent partial payments from exceeding the due balance.
router.post('/', authorize('super_admin', 'admin', 'incharge'), async (req: AuthRequest, res: Response) => {
  const client = await pool.connect();
  let inTransaction = false;
  try {
    const {
      student_id, enrollment_id, payment_method_id,
      amount, payment_date, transaction_reference, notes, payment_type, fee_type,
    } = req.body;
    const amt = Number(amount);
    if (!student_id || !Number.isFinite(amt) || amt <= 0) {
      res.status(400).json({ success: false, message: 'student_id and a positive amount are required' });
      return;
    }

    await client.query('BEGIN');
    inTransaction = true;

    if (payment_method_id) {
      const method = await client.query('SELECT id FROM payment_methods WHERE id=$1 AND is_enabled=TRUE', [payment_method_id]);
      if (!method.rows.length) {
        await client.query('ROLLBACK'); inTransaction = false;
        res.status(400).json({ success: false, message: 'Selected payment method is not enabled' });
        return;
      }
    }

    if (enrollment_id) {
      const enrollmentCheck = await client.query(
        'SELECT id, student_id, status, total_fee, discount FROM enrollments WHERE id=$1 FOR UPDATE',
        [enrollment_id]
      );
      if (!enrollmentCheck.rows.length) {
        await client.query('ROLLBACK'); inTransaction = false;
        res.status(400).json({ success: false, message: 'Enrollment not found' });
        return;
      }
      const enrollment = enrollmentCheck.rows[0];
      if (Number(enrollment.student_id) !== Number(student_id)) {
        await client.query('ROLLBACK'); inTransaction = false;
        res.status(400).json({ success: false, message: 'Payment student does not match enrollment student' });
        return;
      }
      if (enrollment.status !== 'approved') {
        await client.query('ROLLBACK'); inTransaction = false;
        res.status(400).json({ success: false, message: 'Payments can only be recorded for approved enrollments' });
        return;
      }
      const paid = await client.query(
        `SELECT COALESCE(SUM(amount),0)::numeric AS paid FROM payments
         WHERE enrollment_id=$1 AND status='verified'`, [enrollment_id]
      );
      const due = Math.max(0, Number(enrollment.total_fee || 0) - Number(enrollment.discount || 0) - Number(paid.rows[0].paid || 0));
      if (amt > due + 0.000001) {
        await client.query('ROLLBACK'); inTransaction = false;
        res.status(400).json({ success: false, message: `Payment exceeds the outstanding balance of ₹${due.toLocaleString('en-IN')}` });
        return;
      }
    }

    const result = await client.query(
      `INSERT INTO payments
         (student_id, enrollment_id, payment_method_id, amount, payment_date,
          transaction_reference, notes, payment_type, status, verified_by, verified_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'verified',$9,NOW()) RETURNING *`,
      [student_id, enrollment_id || null, payment_method_id || null, amt,
       payment_date || new Date().toISOString().split('T')[0], transaction_reference || null,
       notes || null, payment_type || fee_type || 'course_fee', req.user!.id]
    );
    await client.query('COMMIT'); inTransaction = false;
    res.status(201).json({ success: true, data: result.rows[0] });
  } catch (err) {
    if (inTransaction) await client.query('ROLLBACK');
    console.error('POST /payments error:', err);
    res.status(500).json({ success: false, message: 'Server error' });
  } finally {
    client.release();
  }
});

// Unified edit/delete for the Overall Payment History table.
router.put('/overall-history/:source/:id', authorize('super_admin', 'admin'), async (req: AuthRequest, res: Response) => {
  const { source } = req.params;
  const { amount, payment_date, payment_method, payment_method_id, reference, notes } = req.body;
  const amt = Number(amount);
  if (!Number.isFinite(amt) || amt <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(String(payment_date || ''))) {
    res.status(400).json({ success: false, message: 'Enter a valid amount and payment date' }); return;
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    if (source === 'payment') {
      const old = await client.query('SELECT * FROM payments WHERE id=$1 FOR UPDATE', [req.params.id]);
      if (!old.rows.length) throw new Error('Payment not found');
      const p = old.rows[0];
      if (p.enrollment_id) {
        const due = await client.query(`SELECT GREATEST(e.total_fee-COALESCE(e.discount,0)-(SELECT COALESCE(SUM(amount),0) FROM payments WHERE enrollment_id=e.id AND status='verified' AND id<>$2),0) AS due FROM enrollments e WHERE e.id=$1`, [p.enrollment_id, req.params.id]);
        if (amt > Number(due.rows[0]?.due || 0) + 0.000001) throw new Error('Edited amount exceeds the remaining tuition balance');
      }
      await client.query(`UPDATE payments SET amount=$1,payment_date=$2,payment_method_id=$3,transaction_reference=$4,notes=$5 WHERE id=$6`, [amt,payment_date,payment_method_id || p.payment_method_id,reference || null,notes || null,req.params.id]);
    } else if (source === 'hostel') {
      const old = await client.query('SELECT * FROM hostel_payments WHERE id=$1 FOR UPDATE', [req.params.id]);
      if (!old.rows.length) throw new Error('Payment not found');
      const p = old.rows[0];
      const due = await client.query(`SELECT GREATEST(COALESCE(fp.hostel_fee,0)+COALESCE(fp.mess_fee,0)-COALESCE(fp.discount,0)-(SELECT COALESCE(SUM(hp.amount),0) FROM hostel_payments hp WHERE (hp.period_id=fp.id OR (hp.period_id IS NULL AND hp.hostel_record_id=fp.hostel_record_id AND hp.payment_date BETWEEN fp.start_date AND fp.end_date)) AND hp.id<>$2),0) AS due FROM hostel_fee_periods fp WHERE (fp.id=$1 OR ($1::int IS NULL AND fp.hostel_record_id=$3 AND $4::date BETWEEN fp.start_date AND fp.end_date))`, [p.period_id, req.params.id, p.hostel_record_id, p.payment_date]);
      if (amt > Number(due.rows[0]?.due || 0) + 0.000001) throw new Error('Edited amount exceeds the remaining hostel balance');
      await client.query('UPDATE hostel_payments SET amount=$1,payment_date=$2,payment_method=$3,reference=$4,notes=$5 WHERE id=$6', [amt,payment_date,payment_method || p.payment_method,reference || null,notes || null,req.params.id]);
      await client.query('UPDATE hostel_records SET paid_amount=(SELECT COALESCE(SUM(amount),0) FROM hostel_payments WHERE hostel_record_id=$1) WHERE id=$1',[p.hostel_record_id]);
    } else if (source === 'exam') {
      const old = await client.query('SELECT * FROM exam_fee_payments WHERE id=$1 FOR UPDATE', [req.params.id]);
      if (!old.rows.length) throw new Error('Payment not found');
      const p = old.rows[0];
      const due = await client.query(`SELECT GREATEST(efr.exam_fee-COALESCE(efr.discount,0)-(SELECT COALESCE(SUM(amount),0) FROM exam_fee_payments WHERE exam_fee_record_id=efr.id AND id<>$2),0) AS due FROM exam_fee_records efr WHERE efr.id=$1`, [p.exam_fee_record_id, req.params.id]);
      if (amt > Number(due.rows[0]?.due || 0) + 0.000001) throw new Error('Edited amount exceeds the remaining exam fee balance');
      await client.query('UPDATE exam_fee_payments SET amount=$1,payment_date=$2,payment_method=$3,reference=$4,notes=$5 WHERE id=$6', [amt,payment_date,payment_method || p.payment_method,reference || null,notes || null,req.params.id]);
      await client.query('UPDATE exam_fee_records SET paid_amount=(SELECT COALESCE(SUM(amount),0) FROM exam_fee_payments WHERE exam_fee_record_id=$1) WHERE id=$1',[p.exam_fee_record_id]);
    } else { throw new Error('Unsupported payment type'); }
    await client.query('COMMIT');
    res.json({ success: true, message: 'Payment updated successfully' });
  } catch (err: any) {
    await client.query('ROLLBACK');
    res.status(err.message === 'Payment not found' ? 404 : 400).json({ success: false, message: err.message || 'Unable to update payment' });
  } finally { client.release(); }
});

router.delete('/overall-history/:source/:id', authorize('super_admin', 'admin'), async (req: AuthRequest, res: Response) => {
  const { source, id } = req.params;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    if (source === 'payment') await client.query('DELETE FROM payments WHERE id=$1', [id]);
    else if (source === 'hostel') {
      const old = await client.query('SELECT hostel_record_id FROM hostel_payments WHERE id=$1 FOR UPDATE', [id]);
      if (!old.rows.length) throw new Error('Payment not found');
      const recordId = old.rows[0].hostel_record_id;
      await client.query('DELETE FROM hostel_payments WHERE id=$1', [id]);
      await client.query('UPDATE hostel_records SET paid_amount=(SELECT COALESCE(SUM(amount),0) FROM hostel_payments WHERE hostel_record_id=$1) WHERE id=$1', [recordId]);
    } else if (source === 'exam') {
      const old = await client.query('SELECT exam_fee_record_id FROM exam_fee_payments WHERE id=$1 FOR UPDATE', [id]);
      if (!old.rows.length) throw new Error('Payment not found');
      const recordId = old.rows[0].exam_fee_record_id;
      await client.query('DELETE FROM exam_fee_payments WHERE id=$1', [id]);
      await client.query('UPDATE exam_fee_records SET paid_amount=(SELECT COALESCE(SUM(amount),0) FROM exam_fee_payments WHERE exam_fee_record_id=$1) WHERE id=$1', [recordId]);
    } else throw new Error('Unsupported payment type');
    await client.query('COMMIT'); res.json({ success: true, message: 'Payment deleted successfully' });
  } catch (err: any) {
    await client.query('ROLLBACK'); res.status(err.message === 'Payment not found' ? 404 : 400).json({ success: false, message: err.message || 'Unable to delete payment' });
  } finally { client.release(); }
});

// GET /api/payments/:id
router.get('/:id', authorize('super_admin', 'admin', 'incharge'), async (req: AuthRequest, res: Response) => {
  try {
    const result = await query(
      `SELECT p.*, s.full_name AS student_name, s.student_id AS student_code, pm.method_type
       FROM payments p
       LEFT JOIN students s ON s.id = p.student_id
       LEFT JOIN payment_methods pm ON pm.id = p.payment_method_id
       WHERE p.id=$1`,
      [req.params.id]
    );
    if (result.rows.length === 0) {
      res.status(404).json({ success: false, message: 'Not found' });
      return;
    }
    res.json({ success: true, data: result.rows[0] });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// PUT /api/payments/:id
router.put('/:id', authorize('super_admin', 'admin'), async (req: AuthRequest, res: Response) => {
  try {
    const {
      student_id, enrollment_id, payment_method_id,
      amount, payment_date, transaction_reference, notes, status, payment_type, fee_type,
    } = req.body;
    if (!student_id || !amount) {
      res.status(400).json({ success: false, message: 'student_id and amount required' });
      return;
    }
    const result = await query(
      `UPDATE payments
       SET student_id=$1, enrollment_id=$2, payment_method_id=$3, amount=$4,
           payment_date=$5, transaction_reference=$6, notes=$7, payment_type=$8, status=$9
       WHERE id=$10 RETURNING *`,
      [
        student_id,
        enrollment_id   || null,
        payment_method_id || null,
        Number(amount),
        payment_date || new Date().toISOString().split('T')[0],
        transaction_reference || null,
        notes || null,
        payment_type || fee_type || 'course_fee',
        status || 'verified',
        req.params.id,
      ]
    );
    if (result.rows.length === 0) {
      res.status(404).json({ success: false, message: 'Not found' });
      return;
    }
    res.json({ success: true, data: result.rows[0] });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// DELETE /api/payments/:id
router.delete('/:id', authorize('super_admin', 'admin'), async (req: AuthRequest, res: Response) => {
  try {
    await query('DELETE FROM payments WHERE id=$1', [req.params.id]);
    res.json({ success: true, message: 'Payment deleted' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

export default router;
