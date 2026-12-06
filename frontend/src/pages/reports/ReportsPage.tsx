import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FiDownload, FiFileText, FiPrinter, FiRefreshCw, FiHome, FiUsers, FiDollarSign, FiCheckCircle } from 'react-icons/fi';
import { toast } from 'react-toastify';
import api from '../../api/axios';

type ReportType = 'enrollment' | 'hostel' | 'exam-fee' | 'uniform';
const labels: Record<ReportType, string> = {
  enrollment: 'Tuition Report',
  hostel: 'Hostel Report',
  'exam-fee': 'Exam Fee Report',
  uniform: 'Uniform Report',
};
const endpoints: Record<ReportType, string> = {
  enrollment: '/reports/enrollment',
  hostel: '/reports/hostel',
  'exam-fee': '/reports/exam-fee',
  uniform: '/reports/uniform',
};
const money = (v: unknown) => `₹${Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
const fmtDate = (v: unknown) => {
  if (!v) return '—';
  const s = String(v);
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(s)) return s;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? s : d.toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric' });
};
const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;

const reportMonthValue = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
const reportMonthLabel = (value: string) => {
  const [year, month] = value.split('-').map(Number);
  return new Date(year, month - 1, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
};
const currentAcademicStart = (d = new Date()) => d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1;
const studentYearNumber = (r: any) => { const match = String(r.batch_name || '').match(/(20\d{2})\s*[-–/]\s*(20\d{2})/); const start = match ? Number(match[1]) : Number(String(r.admission_date || '').slice(-4)); return currentAcademicStart() - start + 1; };
const academicYears = () => [2025, 2026];
const academicLabel = (year: number) => `${year}-${year + 2}`;
// A two-year academic period contains 24 monthly periods, April through March two years later.
const reportMonthsForYear = (year: number) => Array.from({ length: 24 }, (_, i) => reportMonthValue(new Date(year, 3 + i, 1)));

const CourseCell = ({ r }: { r: any }) => (
  <div className="report-course-cell">
    <strong>{r.course_name || '—'}</strong>
    {r.master_course && <span>{r.master_course}</span>}
  </div>
);

const EnrollmentTable = ({ rows }: { rows: any[] }) => (
  <table className="report-table enrollment-report-table"><thead><tr>
    {['#', 'Student ID', 'Student Name', 'Mobile', 'Email', 'Course', 'Batch', 'Enrollment Date', 'Status', 'Tuition Fee', 'Total Fee', 'Discount', 'Paid', 'Balance'].map(h => <th key={h}>{h}</th>)}
  </tr></thead><tbody>{rows.map((r, i) => <tr key={r.enrollment_id}>
    <td>{i + 1}</td><td>{r.student_code}</td><td>{r.full_name}</td><td>{r.mobile}</td><td>{r.email || '—'}</td>
    <td><CourseCell r={r} /></td><td>{r.batch_name || '—'}</td><td>{fmtDate(r.enrollment_date)}</td><td>{r.status}</td>
    <td>{money(r.course_fee)}</td><td>{money(r.total_fee)}</td><td>{money(r.discount)}</td><td>{money(r.amount_paid)}</td><td>{money(r.balance_due)}</td>
  </tr>)}</tbody></table>
);

const HostelTable = ({ rows }: { rows: any[] }) => (
  <table className="report-table hostel-report-table"><thead><tr>
    {['#', 'Student ID', 'Student Name', 'Year', 'Course / Batch', 'Admission Date', 'Hostel Fee', 'Mess Fee', 'Total Fee', 'Discount', 'Paid', 'Balance', 'Months Pending'].map(h => <th key={h}>{h}</th>)}
  </tr></thead><tbody>{rows.map((r, i) => <tr key={r.hostel_record_id}>
    <td>{i + 1}</td><td>{r.student_code}</td><td>{r.full_name}</td><td>{studentYearNumber(r)}{studentYearNumber(r) === 1 ? 'st' : studentYearNumber(r) === 2 ? 'nd' : 'th'} Year</td>
    <td><div className="report-course-cell"><strong>{r.course_name || '—'}</strong><span>{r.batch_name || '—'}</span></div></td>
    <td>{fmtDate(r.admission_date)}</td><td>{money(r.hostel_fee)}</td><td>{money(r.mess_fee)}</td><td>{money(r.total_fee)}</td><td>{money(r.discount)}</td><td>{money(r.amount_paid)}</td><td>{money(r.balance_due)}</td><td>{Number(r.months_pending || 0)}</td>
  </tr>)}</tbody></table>
);

const ExamTable = ({ rows }: { rows: any[] }) => (
  <table className="report-table exam-report-page-table"><thead><tr>
    {['#', 'Student ID', 'Student Name', 'Course', 'Batch', 'Total Exam Fee', 'Discount', 'Paid', 'Balance'].map(h => <th key={h}>{h}</th>)}
  </tr></thead><tbody>{rows.map((r, i) => <tr key={`${r.student_code}-${i}`}>
    <td>{i + 1}</td><td>{r.student_code}</td><td>{r.full_name}</td><td>{r.course_name || '—'}</td><td>{r.batch_name || '—'}</td><td>{money(r.exam_fee)}</td><td>{money(r.discount)}</td><td>{money(r.amount_paid)}</td><td>{money(r.balance_due)}</td>
  </tr>)}</tbody></table>
);

const UniformTable = ({ rows }: { rows: any[] }) =>  (
  <table className="report-table uniform-report-table"><thead><tr>
    {['#', 'Student Name', 'Student ID', 'Course', 'Batch', 'Year', 'Took Uniform?', 'No. of Sets', 'Price / Set', 'Total Amount', 'Amount Paid', 'Balance', 'Status'].map(h => <th key={h}>{h}</th>)}
  </tr></thead><tbody>{rows.map((r, i) => {
    const sets = Number(r.set_count || 0);
    const total = Number(r.total_amount || 0);
    const paid = Number(r.amount_paid || 0);
    const price = Number(r.price_per_set || 0);
    const received = r.uniform_status === 'received';
    return <tr key={`${r.student_code}-${i}`}>
      <td>{i + 1}</td><td>{r.full_name}</td><td>{r.student_code}</td><td>{r.course_name || '—'}</td><td>{r.batch_name || '—'}</td><td>{r.uniform_year || '—'}</td>
      <td><span className={`uniform-report-pill ${received ? 'received' : 'not-received'}`}>{received ? '✓ Yes' : '— No'}</span></td>
      <td>{sets || '—'}</td><td>{price ? money(price) : '—'}</td><td>{total ? money(total) : '—'}</td><td>{paid ? money(paid) : '—'}</td>
      <td>{money(Math.max(0, Number(r.balance_due || 0)))}</td>
      <td>{received ? 'Received' : 'Not Received'}</td>
    </tr>;
  })}</tbody></table>
);

const ReportsPage: React.FC = () => {
  const [type, setType] = useState<ReportType>('hostel');
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [reportYear, setReportYear] = useState(currentAcademicStart());
  const [hostelMonth] = useState(reportMonthValue(new Date()));
  const [hostelStudentYear, setHostelStudentYear] = useState<1 | 2 | 'overall'>('overall');
  const requestSequence = useRef(0);

  const load = async () => {
    const requestId = ++requestSequence.current;
    setLoading(true);
    try {
      const r = await api.get(endpoints[type], { params: type === 'hostel' ? { year: reportYear, period_month: hostelMonth } : { year: reportYear } });
      if (requestId === requestSequence.current) setRows(r.data.data || []);
    } catch (err: any) {
      if (requestId === requestSequence.current) {
        toast.error(err.response?.data?.message || `Failed to load ${labels[type]}`);
        setRows([]);
      }
    } finally {
      if (requestId === requestSequence.current) setLoading(false);
    }
  };

  useEffect(() => { load(); }, [type, reportYear, hostelMonth]);

  const visibleRows = useMemo(() => {
    if (type !== 'hostel') return rows;
    return hostelStudentYear === 'overall' ? rows : rows.filter(r => studentYearNumber(r) === hostelStudentYear);
  }, [rows, type, hostelStudentYear]);

  const hostelYearGroups = useMemo(() => {
    if (type !== 'hostel') return [];
    const getSummary = (groupRows: any[]) => ({
      students: groupRows.length,
      fee: groupRows.reduce((sum, row) => sum + Number(row.total_fee || 0), 0),
      paid: groupRows.reduce((sum, row) => sum + Number(row.amount_paid || 0), 0),
      balance: groupRows.reduce((sum, row) => sum + Number(row.balance_due || 0), 0),
    });
    const firstYear = rows.filter(row => studentYearNumber(row) === 1);
    const secondYear = rows.filter(row => studentYearNumber(row) === 2);
    return [
      { year: 1 as const, label: '1st Year', ...getSummary(firstYear) },
      { year: 2 as const, label: '2nd Year', ...getSummary(secondYear) },
      { year: 'overall' as const, label: 'Overall', ...getSummary(rows) },
    ];
  }, [rows, type]);

  const totals = useMemo(() => {
    const sum = (k: string) => visibleRows.reduce((a, r) => a + Number(r[k] || 0), 0);
    if (type === 'uniform') {
      return [
        ['TOTAL STUDENTS', visibleRows.length],
        ['UNIFORM RECEIVED', visibleRows.filter(r => r.uniform_status === 'received').length],
        ['TOTAL SETS', sum('set_count')],
        ['TOTAL AMOUNT', money(sum('total_amount'))],
        ['AMOUNT PAID', money(sum('amount_paid'))],
        ['BALANCE', money(sum('balance_due'))],
      ];
    }
    if (type === 'hostel') {
      return [['STUDENTS', visibleRows.length], ['TOTAL FEE VALUE', money(sum('total_fee'))], ['PAID AMOUNT', money(sum('amount_paid'))], ['BALANCE TO PAY', money(sum('balance_due'))]];
    }
    if (type === 'enrollment') {
      return [['RECORDS', visibleRows.length], ['TOTAL FEE', money(sum('total_fee'))], ['DISCOUNT', money(sum('discount'))], ['PAID', money(sum('amount_paid'))], ['BALANCE', money(sum('balance_due'))]];
    }
    return [['RECORDS', visibleRows.length], ['TOTAL EXAM FEE', money(sum('exam_fee'))], ['DISCOUNT', money(sum('discount'))], ['PAID', money(sum('amount_paid'))], ['BALANCE', money(sum('balance_due'))]];
  }, [visibleRows, type]);

  const exportCsv = () => {
    let header: string[] = [];
    let data: any[][] = [];
    if (type === 'enrollment') {
      header = ['#', 'Student ID', 'Student Name', 'Mobile', 'Email', 'Course', 'Batch', 'Enrollment Date', 'Status', 'Tuition Fee', 'Total Fee', 'Discount', 'Paid', 'Balance'];
      data = rows.map((r, i) => [i + 1, r.student_code, r.full_name, r.mobile, r.email || '', r.master_course ? `${r.course_name || ''} / ${r.master_course}` : (r.course_name || ''), r.batch_name || '', fmtDate(r.enrollment_date), r.status, Number(r.course_fee || 0), Number(r.total_fee || 0), Number(r.discount || 0), Number(r.amount_paid || 0), Number(r.balance_due || 0)]);
    } else if (type === 'hostel') {
      header = ['#', 'Student ID', 'Student Name', 'Course / Batch', 'Admission Date', 'Hostel Fee', 'Mess Fee', 'Total Fee', 'Discount', 'Paid', 'Balance', 'Months Pending'];
      data = visibleRows.map((r, i) => [i + 1, r.student_code, r.full_name, `${r.course_name || ''} / ${r.batch_name || ''}`, fmtDate(r.admission_date), Number(r.hostel_fee || 0), Number(r.mess_fee || 0), Number(r.total_fee || 0), Number(r.discount || 0), Number(r.amount_paid || 0), Number(r.balance_due || 0), Number(r.months_pending || 0)]);
    } else if (type === 'exam-fee') {
      header = ['#', 'Student ID', 'Student Name', 'Course', 'Batch', 'Total Exam Fee', 'Discount', 'Paid', 'Balance'];
      data = rows.map((r, i) => [i + 1, r.student_code, r.full_name, r.course_name || '', r.batch_name || '', Number(r.exam_fee || 0), Number(r.discount || 0), Number(r.amount_paid || 0), Number(r.balance_due || 0)]);
    } else {
      header = ['#', 'Student Name', 'Student ID', 'Course', 'Batch', 'Year', 'Took Uniform?', 'No. of Sets', 'Price / Set', 'Total Amount', 'Amount Paid', 'Balance', 'Status'];
      data = rows.map((r, i) => {
        const sets = Number(r.set_count || 0), total = Number(r.total_amount || 0), received = r.uniform_status === 'received';
        return [i + 1, r.full_name, r.student_code, r.course_name || '', r.batch_name || '', r.uniform_year || '', received ? 'Yes' : 'No', sets, Number(r.price_per_set || 0), total, Number(r.amount_paid || 0), Number(r.balance_due || 0), received ? 'Received' : 'Not Received'];
      });
    }
    const lines = [header, ...data].map(row => row.map(esc).join(','));
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = `${type}-report.csv`; a.click(); URL.revokeObjectURL(url);
  };

  const table = type === 'enrollment' ? <EnrollmentTable rows={rows} /> : type === 'hostel' ? <HostelTable rows={visibleRows} /> : type === 'exam-fee' ? <ExamTable rows={rows} /> : <UniformTable rows={rows} />;

  const hostelReportView = (
    <div className="hostel-report-page report-print-area">
      <div className="page-header">
        <div><h1 className="page-title">Hostel Reports</h1><p className="page-subtitle">Year-wise hostel fee summary and outstanding details</p></div>
        <button className="btn btn-secondary" onClick={load} disabled={loading}><FiRefreshCw className={loading ? 'report-spin' : ''} /> Refresh</button>
      </div>

      <div className="card report-selector hostel-report-type-selector">
        {(['enrollment', 'hostel', 'exam-fee', 'uniform'] as ReportType[]).map(reportType => (
          <button key={reportType} className={`report-type-btn ${type === reportType ? 'active' : ''}`} onClick={() => setType(reportType)}>
            <FiFileText /> {labels[reportType]}
          </button>
        ))}
      </div>

      <section className="hostel-report-toolbar">
        <div className="hostel-report-section-title">
          <span className="hostel-report-section-icon"><FiHome /></span>
          <div><strong>Admin Summary</strong><small>Current month: {reportMonthLabel(hostelMonth)}</small></div>
        </div>
        <div className="hostel-report-period"><span>Academic year</span><strong>{academicLabel(reportYear)}</strong></div>
      </section>

      <section className="hostel-report-summary-grid" aria-label="Hostel fee summary by year">
        {hostelYearGroups.map(group => (
          <button type="button" key={String(group.year)}
            className={`hostel-report-summary-card ${group.year === 1 ? 'year-one' : group.year === 2 ? 'year-two' : 'year-overall'} ${hostelStudentYear === group.year ? 'selected' : ''}`}
            onClick={() => setHostelStudentYear(group.year)} aria-pressed={hostelStudentYear === group.year}>
            <span className="hostel-report-card-heading">
              <span className="hostel-report-card-icon">{group.year === 1 ? <FiUsers /> : group.year === 2 ? <FiHome /> : <FiDollarSign />}</span>
              <strong>{group.label}</strong>
            </span>
            <span className="hostel-report-stat"><span>Students</span><b>{group.students}</b></span>
            <span className="hostel-report-stat"><span>Total fee value</span><b className="fee-value">{money(group.fee)}</b></span>
            <span className="hostel-report-stat"><span>Paid amount</span><b className="paid-value">{money(group.paid)}</b></span>
            <span className="hostel-report-stat balance-stat"><span>Balance to pay</span><b className="balance-value">{money(group.balance)}</b></span>
            <span className="hostel-report-progress"><i style={{ width: `${group.fee > 0 ? Math.min(100, (group.paid / group.fee) * 100) : 0}%` }} /></span>
            <span className="hostel-report-collected">{group.fee > 0 ? `${Math.round((group.paid / group.fee) * 100)}% collected` : 'No fees raised yet'}</span>
          </button>
        ))}
      </section>

      <section className="hostel-report-breakdown">
        <div className="hostel-report-breakdown-heading">
          <div><h2>Year-wise Summary</h2><p>Fee totals based on hostel bills raised up to {reportMonthLabel(hostelMonth)}</p></div>
        </div>
        <div className="hostel-report-table-scroll">
          <table className="hostel-report-data-table">
            <thead><tr><th>Academic year</th><th className="numeric">Students</th><th className="numeric">Total value</th><th className="numeric">Paid</th><th className="numeric">Balance</th></tr></thead>
            <tbody>{hostelYearGroups.map(group => (
              <tr key={String(group.year)} className={hostelStudentYear === group.year ? 'active-row' : ''} onClick={() => setHostelStudentYear(group.year)}>
                <td><button type="button" className="hostel-report-row-link" onClick={() => setHostelStudentYear(group.year)}>{group.label}</button></td>
                <td className="numeric">{group.students}</td><td className="numeric fee-value">{money(group.fee)}</td><td className="numeric paid-value">{money(group.paid)}</td><td className="numeric balance-value">{money(group.balance)}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      </section>

      <section className="hostel-report-breakdown hostel-report-outstanding">
        <div className="hostel-report-breakdown-heading">
          <div><h2>{hostelStudentYear === 'overall' ? 'Hostel Students' : `${hostelStudentYear === 1 ? '1st Year' : '2nd Year'} · Hostel Students`}</h2><p>All active hostel students for the selected reporting period, including students with no outstanding balance</p></div>
          <div className="hostel-report-actions">
            <button className="btn btn-secondary" onClick={exportCsv} disabled={!visibleRows.length}><FiDownload /> Export CSV</button>
            <button className="btn btn-secondary" onClick={() => window.print()} disabled={!visibleRows.length}><FiPrinter /> Print</button>
          </div>
        </div>
        {loading ? <div className="empty-state">Loading hostel report…</div> : visibleRows.length === 0 ? (
          <div className="hostel-report-empty"><FiCheckCircle /><strong>No hostel students found</strong><span>There are no active hostel students for this selection.</span></div>
        ) : (
          <div className="hostel-report-table-scroll">
            <table className="hostel-report-data-table hostel-report-students-table">
              <thead><tr><th>#</th><th>Student ID</th><th>Student name</th><th>Year</th><th>Course / Batch</th><th>Admission date</th><th className="numeric">Hostel fee</th><th className="numeric">Mess fee</th><th className="numeric">Total fee</th><th className="numeric">Paid</th><th className="numeric">Outstanding</th><th className="numeric">Months pending</th></tr></thead>
              <tbody>{visibleRows.map((row, index) => {
                const year = studentYearNumber(row);
                const suffix = year === 1 ? 'st' : year === 2 ? 'nd' : 'th';
                return <tr key={row.hostel_record_id}>
                  <td>{index + 1}</td><td className="muted-cell">{row.student_code}</td><td className="student-name-cell">{row.full_name}</td><td><span className="hostel-report-year-pill">{year}{suffix} Year</span></td>
                  <td><span className="course-name-cell">{row.course_name || '—'}</span><small className="batch-name-cell">{row.batch_name || '—'}</small></td>
                  <td>{fmtDate(row.admission_date)}</td><td className="numeric">{money(row.hostel_fee)}</td><td className="numeric">{money(row.mess_fee)}</td><td className="numeric fee-value">{money(row.total_fee)}</td><td className="numeric paid-value">{money(row.amount_paid)}</td><td className="numeric balance-value">{money(row.balance_due)}</td><td className="numeric">{Number(row.months_pending || 0)}</td>
                </tr>;
              })}</tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );

  const standardReportView = (
    <div>
      <div className="page-header"><div><h1 className="page-title">Reports</h1><p className="page-subtitle">Current database reports with consistent dates, spacing, fonts and numbers.</p></div><button className="btn btn-secondary" onClick={load}><FiRefreshCw /> Refresh</button></div>
      <div className="card report-selector">
        {(['enrollment', 'hostel', 'exam-fee', 'uniform'] as ReportType[]).map(t => <button key={t} className={`report-type-btn ${type === t ? 'active' : ''}`} onClick={() => setType(t)}><FiFileText /> {labels[t]}</button>)}
      </div>
      <div className="card" style={{ marginBottom: 16, display: 'flex', gap: 12, alignItems: 'end', flexWrap: 'wrap' }}>
        <div className="form-group" style={{ margin: 0, minWidth: 220 }}><label className="form-label">Academic Year</label><select className="form-control" value={reportYear} onChange={e => setReportYear(Number(e.target.value))}>{academicYears().map(year => <option key={year} value={year}>{academicLabel(year)}</option>)}</select></div>
        <div style={{ fontSize: 12, color: 'var(--text-muted)', paddingBottom: 10 }}>Selected period: <strong>{academicLabel(reportYear)}</strong></div>
      </div>
      <div className="card report-print-area">
        <div className="report-title-row"><div><h2>{labels[type]}</h2><p>Generated from current ERP data · {academicLabel(reportYear)}</p></div><div className="report-actions"><button className="btn btn-secondary" onClick={exportCsv} disabled={!visibleRows.length}><FiDownload /> Export CSV</button><button className="btn btn-secondary" onClick={() => window.print()} disabled={!visibleRows.length}><FiPrinter /> Print</button></div></div>
        <div className={`report-summary ${type === 'uniform' ? 'uniform-report-summary' : ''}`}>{totals.map(([k, v]) => <div className="report-summary-card" key={String(k)}><span>{k}</span><strong>{v}</strong></div>)}</div>
        {loading ? <div className="empty-state">Loading report…</div> : visibleRows.length === 0 ? <div className="empty-state"><h3>No data</h3><p>No records are available for this report.</p></div> : <div className="report-table-wrap">{table}</div>}
      </div>
    </div>
  );

  return type === 'hostel' ? hostelReportView : standardReportView;
};

export default ReportsPage;
