import React, { useState, useEffect } from 'react';
import { NavLink, Outlet, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { FaRobot } from 'react-icons/fa';
import {
  FiHome, FiUsers, FiVideo, FiUser, FiLogOut, FiMenu, FiX, FiUserCheck,
  FiCreditCard, FiCalendar, FiAlertCircle, FiUserX, FiDollarSign, FiSettings,
  FiBookOpen, FiLayers, FiChevronDown, FiChevronRight, FiFileText, FiUserPlus, FiTarget,
} from 'react-icons/fi';

const Layout: React.FC = () => {
  const { user, logout, token } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(() => (typeof window === 'undefined' ? true : window.innerWidth > 768));
  // Mobile only: close the slide-in sidebar after navigating to another page
  useEffect(() => {
    if (window.innerWidth <= 768) setSidebarOpen(false);
  }, [location.pathname]);
  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatQuestion, setChatQuestion] = useState('');
  const [chatBusy, setChatBusy] = useState(false);
  const [chatMessages, setChatMessages] = useState<Array<{ role: 'user' | 'bot'; text: string }>>([
    { role: 'bot', text: 'Hello! I am Nalam Academy Assistant. Ask me about students, courses, paid fees or pending fees.' },
  ]);

  const sendChatQuestion = async (event: React.FormEvent) => {
    event.preventDefault();
    const question = chatQuestion.trim();
    if (!question || chatBusy || !token) return;
    setChatQuestion('');
    setChatMessages(items => [...items, { role: 'user', text: question }]);
    setChatBusy(true);
    try {
      const response = await fetch(`http://${window.location.hostname}:5110/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ question }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || 'Could not get an answer.');
      setChatMessages(items => [...items, { role: 'bot', text: String(data.text || 'No answer available.') }]);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Chatbot is unavailable. Please check that its service is running.';
      setChatMessages(items => [...items, { role: 'bot', text: message.includes('Failed to fetch') ? 'Nalam Chatbot service is not running or is not reachable on port 5110.' : message }]);
    } finally {
      setChatBusy(false);
    }
  };
  const settingsSubPaths = ['/courses', '/batches', '/payment-methods', '/admission-sources', '/senior-staff', '/reports', '/users'];
  const isOnSettingsRoute = settingsSubPaths.some(p => location.pathname.startsWith(p));
  const [settingsOpen, setSettingsOpen] = useState(isOnSettingsRoute);

  const role = user?.role || '';
  const isAdmin    = role === 'super_admin' || role === 'admin';
  const isIncharge = role === 'incharge';
  const isTeacher  = role === 'teacher';

  const roleLabel: Record<string, string> = {
    super_admin: 'Admin',
    admin:       'Admin',
    incharge:    'Incharge',
    teacher:     'Teacher',
  };

  const roleColor: Record<string, string> = {
    super_admin: 'var(--accent)',
    admin:       'var(--accent)',
    incharge:    '#f59e0b',
    teacher:     '#10b981',
  };

  // Settings sub-items (Courses, Batches, Payment Methods) — Admin only
  const settingsSubItems = [
    { to: '/courses',         icon: <FiBookOpen />, label: 'Courses'         },
    { to: '/batches',         icon: <FiLayers />,   label: 'Batches'         },
    { to: '/payment-methods',   icon: <FiDollarSign />, label: 'Payment Methods' },
    { to: '/admission-sources', icon: <FiTarget />,     label: 'Source' },
    { to: '/senior-staff',      icon: <FiUsers />,      label: 'Senior Staff' },
    { to: '/users',             icon: <FiSettings />,   label: 'Users'             },
  ];

  const isSettingsActive = settingsSubItems.some(item => location.pathname.startsWith(item.to));

  // Main nav items (without items moved to Settings)
  const navItems = [
    {
      to: '/new-admissions', icon: <FiUserPlus />, label: 'New Candidates',
      show: isAdmin || isIncharge,
    },
    {
      to: '/students', icon: <FiUsers />, label: 'Student List',
      show: isAdmin || isIncharge || isTeacher,
    },
    {
      to: '/enrollments', icon: <FiUserCheck />, label: 'Enrollment',
      show: isAdmin || isIncharge,
    },
    {
      to: '/attendance', icon: <FiCalendar />, label: 'Attendance',
      show: isAdmin || isIncharge || isTeacher,
    },
    {
      to: '/videos', icon: <FiVideo />, label: 'Videos',
      show: isAdmin || isTeacher,
    },
    {
      to: '/hostel', icon: <FiHome />, label: 'Hostel',
      show: isAdmin,
    },
    {
      to: '/teachers', icon: <FiBookOpen />, label: 'Teachers Master',
      show: isAdmin,
    },
    {
      to: '/exam-fees', icon: <FiFileText />, label: 'Exam Fees',
      show: isAdmin || isIncharge,
    },
    {
      to: '/payment-receipt', icon: <FiCreditCard />, label: 'Payment Receipt',
      show: isAdmin,
    },
    {
      to: '/discontinued-students', icon: <FiUserX />, label: 'Discontinued',
      show: isAdmin,
    },
    {
      to: '/profile', icon: <FiUser />, label: 'Profile',
      show: true,
    },
    {
      to: '/reports', icon: <FiFileText />, label: 'Reports',
      show: isAdmin,
    },
    {
      to: '/dashboard', icon: <FiHome />, label: 'Dashboard',
      show: true,
    },
  ].filter(item => item.show);

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  const avatarContent = user?.photo_url
    ? <img src={user.photo_url} alt="avatar" style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '50%' }} />
    : (user?.full_name?.charAt(0).toUpperCase() || '?');

  return (
    <div className="layout">
      {/* ── Sidebar ─────────────────────────────────── */}
      <aside className={`sidebar ${sidebarOpen ? 'open' : 'collapsed'}`}>
        <div className="sidebar-header">
          <div className="brand">
            <div className="brand-icon">N</div>
            {sidebarOpen && (
              <div className="brand-text">
                <span className="brand-name">EPFT</span>
                <span className="brand-sub">Nalam Academy</span>
              </div>
            )}
          </div>
          <button className="sidebar-toggle" onClick={() => setSidebarOpen(!sidebarOpen)}>
            {sidebarOpen ? <FiX /> : <FiMenu />}
          </button>
        </div>

        {sidebarOpen && (
          <div style={{ padding: '4px 16px 12px', borderBottom: '1px solid var(--border-light)' }}>
            <span style={{
              display: 'inline-block',
              fontSize: 11, fontWeight: 700, padding: '3px 10px', borderRadius: 20,
              background: `${roleColor[role] || 'var(--accent)'}22`,
              color: roleColor[role] || 'var(--accent)',
              textTransform: 'uppercase', letterSpacing: '0.5px',
            }}>
              {roleLabel[role] || role}
            </span>
          </div>
        )}

        <nav className="sidebar-nav">
          {navItems.map(item => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
            >
              <span className="nav-icon">{item.icon}</span>
              {sidebarOpen && <span className="nav-label">{item.label}</span>}
            </NavLink>
          ))}

          {/* ── Settings / Master Data section (Admin only) ── */}
          {isAdmin && (
            <>
              {sidebarOpen ? (
                /* Expanded: collapsible group */
                <div>
                  <button
                    onClick={() => setSettingsOpen(o => !o)}
                    className={`nav-item ${isSettingsActive ? 'active' : ''}`}
                    style={{
                      width: '100%', background: 'none', border: 'none', cursor: 'pointer',
                      display: 'flex', alignItems: 'center', gap: 10,
                      padding: '10px 16px', borderRadius: 10,
                      color: isSettingsActive ? 'var(--accent)' : 'var(--text-secondary)',
                      fontWeight: isSettingsActive ? 700 : 500, fontSize: 14,
                      transition: 'all 0.15s',
                    }}
                  >
                    <span className="nav-icon"><FiSettings /></span>
                    <span className="nav-label" style={{ flex: 1, textAlign: 'left' }}>Settings</span>
                    <span style={{ fontSize: 12, opacity: 0.7 }}>
                      {settingsOpen ? <FiChevronDown /> : <FiChevronRight />}
                    </span>
                  </button>

                  {settingsOpen && (
                    <div style={{ paddingLeft: 16, marginTop: 2 }}>
                      {settingsSubItems.map(sub => (
                        <NavLink
                          key={sub.to}
                          to={sub.to}
                          className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
                          style={{ paddingLeft: 14, fontSize: 13 }}
                        >
                          <span className="nav-icon" style={{ fontSize: 14 }}>{sub.icon}</span>
                          <span className="nav-label">{sub.label}</span>
                        </NavLink>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                /* Collapsed sidebar: show just the Settings icon (tooltip via title) */
                <NavLink
                  to="/users"
                  className={({ isActive }) =>
                    `nav-item ${isActive || isSettingsActive ? 'active' : ''}`
                  }
                  title="Settings"
                >
                  <span className="nav-icon"><FiSettings /></span>
                </NavLink>
              )}
            </>
          )}
        </nav>

        <div className="sidebar-footer">
          <div className="user-info">
            <div className="user-avatar" style={{ overflow: 'hidden' }}>{avatarContent}</div>
            {sidebarOpen && (
              <div className="user-details">
                <span className="user-name">{user?.full_name}</span>
                <span className="user-role">{roleLabel[role] || role}</span>
              </div>
            )}
          </div>
          <button
            className="logout-btn"
            onClick={() => setShowLogoutModal(true)}
            title="Logout"
            style={{
              display: 'flex', alignItems: 'center',
              gap: sidebarOpen ? 8 : 0,
              padding: sidebarOpen ? '8px 14px' : '8px',
              background: 'rgba(239,68,68,0.12)',
              border: '1px solid rgba(239,68,68,0.25)',
              borderRadius: 10, color: '#f87171',
              cursor: 'pointer', fontSize: 13, fontWeight: 600,
              transition: 'all 0.2s', whiteSpace: 'nowrap',
              marginTop: sidebarOpen ? 8 : 0,
              width: sidebarOpen ? '100%' : 'auto',
              justifyContent: 'center',
            }}
          >
            <FiLogOut size={16} />
            {sidebarOpen && <span>Logout</span>}
          </button>
        </div>
      </aside>

      {sidebarOpen && <div className="sidebar-backdrop" onClick={() => setSidebarOpen(false)} />}

      {/* ── Main content ────────────────────────────── */}
      <div className={`main-content ${sidebarOpen ? '' : 'expanded'}`}>
        <header className="topbar">
          <button className="mobile-menu-btn" onClick={() => setSidebarOpen(!sidebarOpen)}>
            <FiMenu />
          </button>
          <div className="topbar-right">
            <div className="topbar-user">
              <div className="user-avatar sm" style={{ overflow: 'hidden' }}>{avatarContent}</div>
              <div style={{ lineHeight: 1.2 }}>
                <div style={{ fontSize: 13, fontWeight: 600 }}>{user?.full_name}</div>
                <div style={{ fontSize: 11, color: roleColor[role] || 'var(--text-muted)', fontWeight: 600 }}>{roleLabel[role] || role}</div>
              </div>
            </div>
            <button
              onClick={() => setShowLogoutModal(true)}
              style={{
                display: 'flex', alignItems: 'center', gap: 6,
                padding: '7px 16px',
                background: 'rgba(239,68,68,0.1)',
                border: '1px solid rgba(239,68,68,0.2)',
                borderRadius: 8, color: '#f87171',
                cursor: 'pointer', fontSize: 13, fontWeight: 600, transition: 'all 0.2s',
              }}
            >
              <FiLogOut size={14} />
              <span>Logout</span>
            </button>
          </div>
        </header>

        <main className="page-content">
          <Outlet />
        </main>
      </div>

      {/* ── Nalam Academy Assistant ─────────────────── */}
      <div style={{ position: 'fixed', right: 24, bottom: 24, zIndex: 5000 }}>
        {chatOpen && (
          <section aria-label="Nalam Academy Assistant" style={{ width: 'min(390px, calc(100vw - 32px))', height: 'min(560px, calc(100vh - 110px))', marginBottom: 12, display: 'flex', flexDirection: 'column', overflow: 'hidden', borderRadius: 16, background: '#111c31', border: '1px solid rgba(139, 124, 255, .45)', boxShadow: '0 18px 55px rgba(0,0,0,.4)' }}>
            <header style={{ padding: '14px 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: '#202b45', color: '#fff' }}>
              <div><div style={{ fontWeight: 700 }}>Nalam Academy Assistant</div><div style={{ fontSize: 11, opacity: .72 }}>Students · Courses · Fees</div></div>
              <button type="button" onClick={() => setChatOpen(false)} aria-label="Close assistant" style={{ border: 0, background: 'transparent', color: '#fff', fontSize: 22, cursor: 'pointer' }}>×</button>
            </header>
            <div aria-live="polite" style={{ flex: 1, overflowY: 'auto', padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
              {chatMessages.map((message, index) => (
                <div key={index} style={{ alignSelf: message.role === 'user' ? 'flex-end' : 'flex-start', maxWidth: '90%', padding: '10px 12px', borderRadius: 12, background: message.role === 'user' ? '#6555df' : '#26334d', color: '#f8fafc', fontSize: 13, lineHeight: 1.5, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{message.text}</div>
              ))}
              {chatBusy && <div style={{ alignSelf: 'flex-start', color: '#aebbd0', fontSize: 12 }}>Checking Academy records...</div>}
            </div>
            <div style={{ padding: 10, borderTop: '1px solid rgba(255,255,255,.1)' }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                {['Hi', "Today's date", 'Show all courses', 'Show students with pending fees'].map(q => <button key={q} type="button" onClick={() => setChatQuestion(q)} style={{ border: '1px solid #485675', borderRadius: 20, background: '#1c2941', color: '#dbe5f5', padding: '5px 8px', fontSize: 10, cursor: 'pointer' }}>{q}</button>)}
              </div>
              <form onSubmit={sendChatQuestion} style={{ display: 'flex', gap: 8 }}>
                <input value={chatQuestion} onChange={event => setChatQuestion(event.target.value)} maxLength={300} placeholder="Ask about Academy details..." aria-label="Ask Nalam Academy" style={{ minWidth: 0, flex: 1, borderRadius: 9, border: '1px solid #485675', background: '#0d1729', color: '#fff', padding: '10px 11px', outline: 'none' }} />
                <button type="submit" disabled={chatBusy || !chatQuestion.trim()} style={{ border: 0, borderRadius: 9, background: '#725cf3', color: '#fff', fontWeight: 700, padding: '0 14px', cursor: chatBusy ? 'wait' : 'pointer', opacity: chatBusy || !chatQuestion.trim() ? .6 : 1 }}>Send</button>
              </form>
            </div>
          </section>
        )}
        <button type="button" onClick={() => setChatOpen(open => !open)} aria-label="Open Nalam Academy Assistant" title="Ask Nalam Academy" style={{ width: 58, height: 58, marginLeft: 'auto', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: '50%', border: 'none', background: 'linear-gradient(135deg, #8068ff, #5944d6)', color: '#fff', boxShadow: '0 8px 25px rgba(91,68,214,.45)', cursor: 'pointer' }}>
          <FaRobot size={27} />
        </button>
      </div>

      {/* ── Logout Modal ─────────────────────────────── */}
      {showLogoutModal && (
        <div className="modal-overlay" style={{ zIndex: 9999 }}>
          <div className="modal" style={{ maxWidth: 380, textAlign: 'center' }}>
            <div style={{ marginBottom: 20 }}>
              <div style={{
                width: 64, height: 64, borderRadius: '50%',
                background: 'rgba(239,68,68,0.15)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                margin: '0 auto 16px',
              }}>
                <FiAlertCircle size={30} color="#f87171" />
              </div>
              <h2 style={{ fontSize: 20, fontWeight: 700, marginBottom: 8 }}>Confirm Logout</h2>
              <p style={{ color: 'var(--text-secondary)', fontSize: 14 }}>
                Are you sure you want to logout?
              </p>
            </div>
            <div style={{ display: 'flex', gap: 10 }}>
              <button className="btn btn-secondary" style={{ flex: 1 }} onClick={() => setShowLogoutModal(false)} autoFocus>
                Cancel
              </button>
              <button
                style={{
                  flex: 1, padding: '10px 20px',
                  background: 'linear-gradient(135deg, #ef4444, #dc2626)',
                  border: 'none', borderRadius: 10, color: '#fff',
                  fontWeight: 700, fontSize: 14, cursor: 'pointer',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                }}
                onClick={handleLogout}
              >
                <FiLogOut size={15} /> Logout
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Layout;
