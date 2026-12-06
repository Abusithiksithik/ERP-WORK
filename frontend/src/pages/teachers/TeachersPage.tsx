import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { FiUsers, FiUserPlus, FiEdit2, FiPower, FiX, FiRefreshCw, FiBriefcase, FiCheckCircle, FiClock, FiAward, FiUserCheck, FiUserX, FiBookOpen } from 'react-icons/fi';
import { toast } from 'react-toastify';
import api from '../../api/axios';

type Course = { id: number; course_name: string };
type Batch = { id: number; batch_name: string };
type Teacher = {
  id: number; teacher_code: string; teacher_name: string; mobile: string; email: string | null;
  joining_date: string | null; qualification: string | null; designation: string; employment_type: string;
  experience_years: number; course_ids: number[]; batch_ids: number[]; subjects: string | null; status: 'active'|'inactive';
  courses?: Course[]; batches?: Batch[];
};
type Form = Omit<Teacher, 'id'|'teacher_code'|'courses'|'batches'>;
const blank: Form = { teacher_name:'', mobile:'', email:'', joining_date:new Date().toISOString().slice(0,10), qualification:'',
  designation:'Lecturer', employment_type:'Full-time', experience_years:0, course_ids:[], batch_ids:[], subjects:'', status:'active' };
const dateText = (v?: string|null) => v ? new Date(`${v.slice(0,10)}T00:00:00`).toLocaleDateString('en-IN',{day:'2-digit',month:'short',year:'numeric'}) : '—';
const currentAcademicStart = () => { const d = new Date(); return d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1; };
const batchYearLabel = (name: string): '1st Year' | '2nd Year' | null => {
  const match = String(name || '').match(/(20\d{2})/);
  if (!match) return null;
  const start = Number(match[1]);
  const diff = currentAcademicStart() - start + 1;
  return diff === 1 ? '1st Year' : diff === 2 ? '2nd Year' : null;
};

const TeachersPage: React.FC = () => {
  const [teachers,setTeachers] = useState<Teacher[]>([]);
  const [courses,setCourses] = useState<Course[]>([]);
  const [batches,setBatches] = useState<Batch[]>([]);
  const [search,setSearch] = useState('');
  const [courseFilter,setCourseFilter] = useState('');
  const [batchFilter,setBatchFilter] = useState('');
  const [typeFilter,setTypeFilter] = useState('');
  const [statusFilter,setStatusFilter] = useState('all');
  const [loading,setLoading] = useState(true);
  const [modal,setModal] = useState(false);
  const [editing,setEditing] = useState<Teacher|null>(null);
  const [form,setForm] = useState<Form>(blank);
  const [saving,setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [t,c,b] = await Promise.all([
        api.get('/teachers',{params:{search:search.trim()||undefined,status:statusFilter,course_id:courseFilter||undefined}}),
        api.get('/courses'), api.get('/batches')
      ]);
      setTeachers(t.data.data || []);
      setCourses(c.data.data || []);
      setBatches(b.data.data || []);
    } catch (e:any) { toast.error(e.response?.data?.message || 'Unable to load teachers'); }
    finally { setLoading(false); }
  },[search,statusFilter,courseFilter,batchFilter]);
  useEffect(()=>{ void load(); },[load]);

  const yearBatchIds = useMemo(() => ({
    '1st Year': batches.filter(b => batchYearLabel(b.batch_name) === '1st Year').map(b => b.id),
    '2nd Year': batches.filter(b => batchYearLabel(b.batch_name) === '2nd Year').map(b => b.id),
  }), [batches]);
  const visibleTeachers = useMemo(() => teachers.filter(t => {
    if (typeFilter && t.employment_type !== typeFilter) return false;
    if (batchFilter && !(t.batch_ids || []).some(id => yearBatchIds[batchFilter as '1st Year' | '2nd Year'].includes(id))) return false;
    return true;
  }), [teachers, typeFilter, batchFilter, yearBatchIds]);
  const stats = useMemo(()=>({
    total:teachers.length, active:teachers.filter(t=>t.status==='active').length,
    full:teachers.filter(t=>t.employment_type==='Full-time' && t.status==='active').length,
    visiting:teachers.filter(t=>t.employment_type==='Visiting' && t.status==='active').length
  }),[teachers]);

  const openAdd = () => { setEditing(null); setForm({...blank,joining_date:new Date().toISOString().slice(0,10)}); setModal(true); };
  const openEdit = (t:Teacher) => {
    setEditing(t);
    setForm({teacher_name:t.teacher_name,mobile:t.mobile,email:t.email||'',joining_date:t.joining_date?.slice(0,10)||'',
      qualification:t.qualification||'',designation:t.designation||'Lecturer',employment_type:t.employment_type||'Full-time',
      experience_years:Number(t.experience_years||0),course_ids:Array.isArray(t.course_ids)?t.course_ids:[],
      batch_ids:Array.isArray(t.batch_ids)?t.batch_ids:[],subjects:t.subjects||'',status:t.status});
    setModal(true);
  };
  const submit = async (e:React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{10}$/.test(form.mobile.replace(/\D/g,''))) { toast.error('Enter a valid 10-digit mobile number'); return; }
    setSaving(true);
    try {
      const payload={...form,mobile:form.mobile.replace(/\D/g,'')};
      if(editing) await api.put(`/teachers/${editing.id}`,payload);
      else await api.post('/teachers',payload);
      toast.success(editing?'Teacher updated successfully':'Teacher added successfully');
      setModal(false); await load();
    } catch(e:any) { toast.error(e.response?.data?.message || 'Unable to save teacher'); }
    finally { setSaving(false); }
  };
  const toggleStatus = async (t:Teacher) => {
    const status=t.status==='active'?'inactive':'active';
    if(!window.confirm(`${status==='active'?'Activate':'Deactivate'} ${t.teacher_name}?`)) return;
    try { await api.patch(`/teachers/${t.id}/status`,{status}); toast.success(`Teacher ${status==='active'?'activated':'deactivated'}`); await load(); }
    catch(e:any){toast.error(e.response?.data?.message||'Unable to update status');}
  };
  const toggleId = (key:'course_ids'|'batch_ids',id:number) => setForm(f=>({...f,[key]:f[key].includes(id)?f[key].filter(x=>x!==id):[...f[key],id]}));
  const toggleYear = (year: '1st Year' | '2nd Year') => {
    const ids = yearBatchIds[year];
    setForm(f => {
      const allSelected = ids.length > 0 && ids.every(id => f.batch_ids.includes(id));
      return { ...f, batch_ids: allSelected ? f.batch_ids.filter(id => !ids.includes(id)) : [...new Set([...f.batch_ids, ...ids])] };
    });
  };

  return <div className="page-container">
    <div className="page-header"><div><h1 className="page-title" style={{display:'flex',alignItems:'center',gap:10}}><FiAward style={{color:'#d6a84f'}}/> Teachers Master</h1><p className="page-subtitle">Faculty list — courses, batches and subjects each teacher handles</p></div>
      <button className="btn btn-primary" onClick={openAdd}><FiUserPlus style={{marginRight:7}}/> Add Teacher</button></div>
    <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(180px,1fr))',gap:14,marginBottom:18}}>
      {[{label:'Total Teachers',value:stats.total,icon:<FiAward/>,tone:'#c49a45',bg:'rgba(196,154,69,.14)'},{label:'Active',value:stats.active,icon:<FiUserCheck/>,tone:'#10b981',bg:'rgba(16,185,129,.13)'},{label:'Full-time',value:stats.full,icon:<FiBriefcase/>,tone:'#38bdf8',bg:'rgba(56,189,248,.13)'},{label:'Visiting',value:stats.visiting,icon:<FiClock/>,tone:'#c084fc',bg:'rgba(192,132,252,.13)'}].map((s,i)=>
        <div className="card" key={s.label} style={{display:'flex',alignItems:'center',gap:14,margin:0,padding:'16px 18px',border:'1px solid rgba(148,163,184,.16)',boxShadow:'0 8px 24px rgba(0,0,0,.10)'}}>
          <div style={{width:46,height:46,borderRadius:14,display:'grid',placeItems:'center',background:s.bg,color:s.tone,fontSize:22,border:'1px solid '+s.tone+'33'}}>{s.icon}</div>
          <div><div style={{fontSize:23,fontWeight:800}}>{s.value}</div><div style={{fontSize:12,color:'var(--text-muted)'}}>{s.label}</div></div>
        </div>)}
    </div>
    <div className="card">
      <div className="search-bar" style={{display:'grid',gridTemplateColumns:'minmax(220px,2fr) repeat(4,minmax(130px,1fr)) auto',gap:10,alignItems:'end'}}>
        <label style={{fontSize:12,color:'var(--text-muted)'}}>Search teacher<input className="form-control" style={{marginTop:6}} placeholder="Name, mobile or teacher ID..." value={search} onChange={e=>setSearch(e.target.value)}/></label>
        <label style={{fontSize:12,color:'var(--text-muted)'}}>Course<select className="form-control" style={{marginTop:6}} value={courseFilter} onChange={e=>setCourseFilter(e.target.value)}><option value="">All Courses</option>{courses.map(c=><option key={c.id} value={c.id}>{c.course_name}</option>)}</select></label>
        <label style={{fontSize:12,color:'var(--text-muted)'}}>Batch<select className="form-control" style={{marginTop:6}} value={batchFilter} onChange={e=>setBatchFilter(e.target.value)}><option value="">All Years</option><option value="1st Year">1st Year</option><option value="2nd Year">2nd Year</option></select></label>
        <label style={{fontSize:12,color:'var(--text-muted)'}}>Type<select className="form-control" style={{marginTop:6}} value={typeFilter} onChange={e=>setTypeFilter(e.target.value)}><option value="">All types</option><option>Full-time</option><option>Visiting</option><option>Part-time</option></select></label>
        <label style={{fontSize:12,color:'var(--text-muted)'}}>Status<select className="form-control" style={{marginTop:6}} value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}><option value="all">All status</option><option value="active">Active</option><option value="inactive">Inactive</option></select></label>
        <button className="btn btn-secondary" onClick={()=>{setSearch('');setCourseFilter('');setBatchFilter('');setTypeFilter('');setStatusFilter('all');}}><FiX/> Clear</button>
      </div>
      <div style={{fontSize:12,color:'var(--text-muted)',margin:'16px 0 10px'}}>Showing {visibleTeachers.length} of {teachers.length} teachers</div>
      {loading?<div style={{padding:40,textAlign:'center'}}>Loading teachers...</div>:<div className="table-container"><table><thead><tr><th>TEACHER</th><th>CONTACT</th><th>QUALIFICATION</th><th>COURSES</th><th>BATCHES</th><th>SUBJECTS</th><th>TYPE / JOINED</th><th>STATUS</th><th>ACTIONS</th></tr></thead>
        <tbody>{visibleTeachers.map(t=><tr key={t.id}>
          <td><strong>{t.teacher_name}</strong><small style={{display:'block',color:'var(--text-muted)'}}>{t.teacher_code} · {t.designation}</small></td>
          <td>{t.mobile}<small style={{display:'block',color:'var(--text-muted)'}}>{t.email||'—'}</small></td>
          <td><strong>{t.qualification||'—'}</strong><small style={{display:'block',color:'var(--text-muted)'}}>{Number(t.experience_years||0)} yrs experience</small></td>
          <td>{(t.courses||[]).map(c=><span key={c.id} style={{display:'inline-block',padding:'4px 8px',margin:2,borderRadius:6,background:'rgba(99,102,241,.16)',fontSize:11,fontWeight:700}}>{c.course_name}</span>)}</td>
          <td>{[...new Set((t.batches||[]).map(b => batchYearLabel(b.batch_name)).filter((v): v is '1st Year'|'2nd Year' => Boolean(v)))].map(year=><span key={year} style={{display:'inline-block',width:'max-content',padding:'5px 9px',margin:'2px',borderRadius:8,background:year==='1st Year'?'rgba(56,189,248,.15)':'rgba(192,132,252,.15)',color:year==='1st Year'?'#38bdf8':'#c084fc',fontSize:11,fontWeight:800,border:'1px solid currentColor'}}>{year}</span>)}</td>
          <td>{t.subjects||'—'}</td><td><strong>{t.employment_type}</strong><small style={{display:'block',color:'var(--text-muted)'}}>{dateText(t.joining_date)}</small></td>
          <td><span style={{padding:'5px 9px',borderRadius:20,background:t.status==='active'?'rgba(16,185,129,.13)':'rgba(148,163,184,.14)',color:t.status==='active'?'#10b981':'#94a3b8',fontSize:11,fontWeight:700}}>{t.status==='active'?'Active':'Inactive'}</span></td>
          <td><div style={{display:'flex',gap:7}}><button className="btn btn-secondary" title="Edit teacher" style={{padding:8}} onClick={()=>openEdit(t)}><FiEdit2/></button><button className="btn" title={t.status==='active'?'Deactivate teacher':'Activate teacher'} style={{padding:'7px 10px',display:'inline-flex',alignItems:'center',gap:6,borderRadius:9,border:'1px solid '+(t.status==='active'?'rgba(239,68,68,.35)':'rgba(16,185,129,.35)'),background:t.status==='active'?'rgba(239,68,68,.10)':'rgba(16,185,129,.10)',color:t.status==='active'?'#f87171':'#34d399',fontSize:11,fontWeight:800}} onClick={()=>void toggleStatus(t)}>{t.status==='active'?<FiUserX/>:<FiUserCheck/>}{t.status==='active'?'Deactivate':'Activate'}</button></div></td>
        </tr>)}</tbody></table>{!teachers.length&&<div className="empty-state">No teachers found. Add your first teacher to get started.</div>}</div>}
      <div style={{display:'flex',justifyContent:'flex-end',marginTop:12}}><button className="btn btn-secondary" onClick={()=>void load()} disabled={loading}><FiRefreshCw style={{marginRight:6}}/> Refresh</button></div>
    </div>
    {modal&&<div className="modal-overlay" onClick={()=>setModal(false)}><div className="modal" onClick={e=>e.stopPropagation()} style={{maxWidth:760,width:'min(760px,96vw)',maxHeight:'92vh',overflowY:'auto'}}>
      <div className="modal-header"><h2 className="modal-title">{editing?'Edit Teacher':'Add Teacher'}</h2><button className="modal-close" onClick={()=>setModal(false)}><FiX/></button></div>
      <form onSubmit={submit}><div className="form-grid">
        <div className="form-group"><label className="form-label">Teacher name *</label><input className="form-control" value={form.teacher_name} onChange={e=>setForm(f=>({...f,teacher_name:e.target.value}))} required maxLength={160}/></div>
        <div className="form-group"><label className="form-label">Mobile *</label><input className="form-control" value={form.mobile} onChange={e=>setForm(f=>({...f,mobile:e.target.value.replace(/\D/g,'').slice(0,10)}))} placeholder="10-digit mobile" required inputMode="numeric"/></div>
        <div className="form-group"><label className="form-label">Email</label><input type="email" className="form-control" value={form.email||''} onChange={e=>setForm(f=>({...f,email:e.target.value}))}/></div>
        <div className="form-group"><label className="form-label">Joining date</label><input type="date" className="form-control" value={form.joining_date||''} onChange={e=>setForm(f=>({...f,joining_date:e.target.value}))}/></div>
        <div className="form-group"><label className="form-label">Qualification</label><input className="form-control" placeholder="e.g. M.Sc MLT, B.Sc DT" value={form.qualification||''} onChange={e=>setForm(f=>({...f,qualification:e.target.value}))}/></div>
        <div className="form-group"><label className="form-label">Designation</label><select className="form-control" value={form.designation} onChange={e=>setForm(f=>({...f,designation:e.target.value}))}>{['Lecturer','Senior Lecturer','Assistant Professor','Professor','Clinical Instructor','Head of Department'].map(x=><option key={x}>{x}</option>)}</select></div>
        <div className="form-group"><label className="form-label">Employment type</label><select className="form-control" value={form.employment_type} onChange={e=>setForm(f=>({...f,employment_type:e.target.value}))}>{['Full-time','Part-time','Visiting'].map(x=><option key={x}>{x}</option>)}</select></div>
        <div className="form-group"><label className="form-label">Experience (years)</label><input type="number" min="0" max="60" step=".5" className="form-control" value={form.experience_years} onChange={e=>setForm(f=>({...f,experience_years:Number(e.target.value)}))}/></div>
      </div>
      <div className="form-group" style={{marginTop:14}}><label className="form-label">Courses handled</label><div style={{display:'flex',gap:18,flexWrap:'wrap',padding:'10px 2px'}}>{courses.map(c=><label key={c.id} style={{display:'flex',gap:7,alignItems:'center'}}><input type="checkbox" checked={form.course_ids.includes(c.id)} onChange={()=>toggleId('course_ids',c.id)}/>{c.course_name}</label>)}</div></div>
      <div className="form-group"><label className="form-label">Years handled</label><div style={{display:'flex',gap:18,flexWrap:'wrap',padding:'10px 2px'}}>{(['1st Year','2nd Year'] as const).map(year=><label key={year} style={{display:'inline-flex',gap:8,alignItems:'center',padding:'9px 13px',borderRadius:10,border:'1px solid '+(yearBatchIds[year].some(id=>form.batch_ids.includes(id))?'rgba(99,102,241,.55)':'var(--border-color, rgba(148,163,184,.2))'),background:year==='1st Year'?'rgba(56,189,248,.08)':'rgba(192,132,252,.08)',fontWeight:700}}><input type="checkbox" checked={yearBatchIds[year].length>0 && yearBatchIds[year].every(id=>form.batch_ids.includes(id))} onChange={()=>toggleYear(year)}/><span style={{color:year==='1st Year'?'#38bdf8':'#c084fc'}}>{year}</span></label>)}</div></div>
      <div className="form-group"><label className="form-label">Subjects</label><input className="form-control" placeholder="Comma separated — e.g. Anatomy, Physiology" value={form.subjects||''} onChange={e=>setForm(f=>({...f,subjects:e.target.value}))}/></div>
      <div className="form-group"><label className="form-label">Status</label><select className="form-control" value={form.status} onChange={e=>setForm(f=>({...f,status:e.target.value as 'active'|'inactive'}))}><option value="active">Active</option><option value="inactive">Inactive</option></select></div>
      <div className="form-actions"><button type="button" className="btn btn-secondary" onClick={()=>setModal(false)}>Cancel</button><button type="submit" className="btn btn-primary" disabled={saving}>{saving?'Saving...':'Save teacher'}</button></div>
      </form>
    </div></div>}
  </div>;
};
export default TeachersPage;
