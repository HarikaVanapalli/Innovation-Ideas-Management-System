import React, { useState, useEffect, useRef } from 'react';
import { 
  Lightbulb, LayoutDashboard, PlusCircle, ShieldAlert, Bell, 
  MessageSquareCode, LogOut, User, Search, Filter, Calendar, 
  ArrowLeft, CheckCircle, XCircle, Clock, Users, Send, AlertTriangle, RefreshCw
} from 'lucide-react';

export default function App() {
  // --- AUTHENTICATION STATE ---
  const [currentUser, setCurrentUser] = useState(() => {
    const saved = localStorage.getItem('user');
    return saved ? JSON.parse(saved) : null;
  });
  
  // Login input states
  const [loginId, setLoginId] = useState('');
  const [loginEmail, setLoginEmail] = useState('');
  const [loginName, setLoginName] = useState('');
  const [loginRole, setLoginRole] = useState('regular');

  // --- CORE UI LAYOUT STATE ---
  const [activeTab, setActiveTab] = useState('dashboard');
  const [selectedIdeaId, setSelectedIdeaId] = useState(null);
  const [notificationOpen, setNotificationOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  
  // --- DATA STATES ---
  const [ideas, setIdeas] = useState([]);
  const [stats, setStats] = useState({ total: 0, new: 0, review: 0, approved: 0, rejected: 0, progress: 0, completed: 0, on_hold: 0 });
  const [notifications, setNotifications] = useState([]);
  const [ideaDetail, setIdeaDetail] = useState(null);

  // Filters State
  const [filterStatus, setFilterStatus] = useState('');
  const [filterCategory, setFilterCategory] = useState('');
  const [filterSearch, setFilterSearch] = useState('');
  const [filterOwner, setFilterOwner] = useState('');

  // Submission Form State
  const [formTitle, setFormTitle] = useState('');
  const [formAbstract, setFormAbstract] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formCategory, setFormCategory] = useState('Process Improvement');
  
  // Duplicate check warning state
  const [duplicateWarning, setDuplicateWarning] = useState(null);
  
  // Detailed Page Add-ons
  const [newComment, setNewComment] = useState('');
  const [collabRequestOpen, setCollabRequestOpen] = useState(false);
  const [collabMessage, setCollabMessage] = useState('');
  
  // Reviewer status update state
  const [reviewerFeedback, setReviewerFeedback] = useState('');

  // --- CHATBOT WIDGET STATE ---
  const [chatInput, setChatInput] = useState('');
  const [chatHistory, setChatHistory] = useState([
    { sender: 'bot', text: 'Hello! I am your AI Innovation Assistant. Ask me anything about submitted ideas, progress states, or statistics!' }
  ]);
  const chatEndRef = useRef(null);

  // --- DYNAMIC NETWORK RESOLUTION ---
  const getApiUrl = (path) => {
    const host = window.location.hostname;
    // Maps automatically to FastAPI port 8000 on whatever host IP is hit
    return `http://${host}:8000${path}`;
  };

  // --- DATA FETCHING & EFFECTS ---
  
  // Fetch lists of ideas & stats
  const fetchIdeasAndStats = async () => {
    try {
      // 1. Fetch Stats
      const statsRes = await fetch(getApiUrl('/api/ideas/stats'));
      if (statsRes.ok) {
        const statsData = await statsRes.json();
        setStats(statsData);
      }

      // 2. Fetch Filtered Ideas
      let queryParams = [];
      if (filterStatus) queryParams.push(`status=${encodeURIComponent(filterStatus)}`);
      if (filterCategory) queryParams.push(`category=${encodeURIComponent(filterCategory)}`);
      if (filterSearch) queryParams.push(`search=${encodeURIComponent(filterSearch)}`);
      if (filterOwner) queryParams.push(`owner_id=${encodeURIComponent(filterOwner)}`);
      
      const ideasRes = await fetch(getApiUrl(`/api/ideas${queryParams.length > 0 ? '?' + queryParams.join('&') : ''}`));
      if (ideasRes.ok) {
        const ideasData = await ideasRes.json();
        setIdeas(ideasData);
      }
    } catch (err) {
      console.error("Error loading dashboard data:", err);
    }
  };

  // Fetch notifications
  const fetchNotifications = async () => {
    try {
      const res = await fetch(getApiUrl('/api/notifications'));
      if (res.ok) {
        const data = await res.json();
        setNotifications(data);
      }
    } catch (err) {
      console.error("Error loading notifications:", err);
    }
  };

  // Fetch specific idea details
  const fetchIdeaDetail = async (id) => {
    if (!id) return;
    try {
      const res = await fetch(getApiUrl(`/api/ideas/${id}`));
      if (res.ok) {
        const data = await res.json();
        setIdeaDetail(data);
      }
    } catch (err) {
      console.error("Error loading idea details:", err);
    }
  };

  // Auto-refresh hook
  useEffect(() => {
    if (currentUser) {
      fetchIdeasAndStats();
      fetchNotifications();
    }
  }, [currentUser, filterStatus, filterCategory, filterSearch, filterOwner]);

  useEffect(() => {
    if (selectedIdeaId) {
      fetchIdeaDetail(selectedIdeaId);
    }
  }, [selectedIdeaId]);

  // Scroll to bottom of chat
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatHistory, chatOpen]);

  // --- CORE HANDLERS ---

  // SSO Login Action
  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    if (!loginId || !loginEmail || !loginName) return;

    try {
      const res = await fetch(getApiUrl('/api/auth/login'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          employee_id: loginId,
          email: loginEmail,
          name: loginName,
          role: loginRole
        })
      });

      if (res.ok) {
        const userData = await res.json();
        setCurrentUser(userData);
        localStorage.setItem('user', JSON.stringify(userData));
      }
    } catch (err) {
      alert("Backend connection failed! Ensure FastAPI container is running.");
      console.error("Login failure:", err);
    }
  };

  // Logout action
  const handleLogout = () => {
    setCurrentUser(null);
    localStorage.removeItem('user');
    setActiveTab('dashboard');
  };

  // Idea Submission Action
  const handleIdeaSubmit = async (e, force = false) => {
    e?.preventDefault();
    if (!formTitle || !formAbstract || !formDesc) return;

    try {
      const res = await fetch(getApiUrl('/api/ideas'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          employee_id: currentUser.employee_id,
          email: currentUser.email,
          title: formTitle,
          abstract: formAbstract,
          description: formDesc,
          category: formCategory,
          force_submit: force
        })
      });

      if (res.ok) {
        const data = await res.json();
        if (data.duplicate_detected) {
          // Warning panel triggered! Render duplicate warning details
          setDuplicateWarning(data);
        } else {
          // Submitted successfully! Clean forms and return to dashboard
          setFormTitle('');
          setFormAbstract('');
          setFormDesc('');
          setDuplicateWarning(null);
          setActiveTab('dashboard');
          fetchIdeasAndStats();
        }
      }
    } catch (err) {
      console.error("Submit failure:", err);
    }
  };

  // Post comment/collaboration feedback note
  const handleAddComment = async (e) => {
    e.preventDefault();
    if (!newComment.trim() || !selectedIdeaId) return;

    try {
      const res = await fetch(getApiUrl(`/api/ideas/${selectedIdeaId}/comments`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          author_id: currentUser.employee_id,
          content: newComment
        })
      });

      if (res.ok) {
        setNewComment('');
        fetchIdeaDetail(selectedIdeaId);
      }
    } catch (err) {
      console.error("Comment submit failed:", err);
    }
  };

  // Send collaboration joining request
  const handleCollaborationRequest = async (e) => {
    e.preventDefault();
    if (!selectedIdeaId) return;

    try {
      const res = await fetch(getApiUrl(`/api/ideas/${selectedIdeaId}/collaborate`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requester_id: currentUser.employee_id,
          requester_email: currentUser.email,
          message: collabMessage || undefined
        })
      });

      if (res.ok) {
        setCollabMessage('');
        setCollabRequestOpen(false);
        fetchIdeaDetail(selectedIdeaId);
      }
    } catch (err) {
      console.error("Collaboration request failed:", err);
    }
  };

  // Reviewer: Update status and add audit log entry
  const handleStatusTransition = async (newStatus) => {
    if (!selectedIdeaId) return;

    try {
      const res = await fetch(getApiUrl(`/api/ideas/${selectedIdeaId}/status`), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          new_status: newStatus,
          changed_by: currentUser.employee_id,
          feedback: reviewerFeedback || undefined
        })
      });

      if (res.ok) {
        setReviewerFeedback('');
        fetchIdeaDetail(selectedIdeaId);
        fetchIdeasAndStats();
      }
    } catch (err) {
      console.error("Status transition failed:", err);
    }
  };

  // Notifications: Run a manual scan for 5-day-stalled in-progress items
  const handleTriggerNotificationsScan = async () => {
    try {
      const res = await fetch(getApiUrl('/api/notifications/trigger-scan'), {
        method: 'POST'
      });
      if (res.ok) {
        fetchNotifications();
        alert("Staleness scan finished! Check notifications panel for newly detected stalled items.");
      }
    } catch (err) {
      console.error("Notifications scan trigger failed:", err);
    }
  };

  // Chat: Submit natural query to assistant
  const handleChatSend = async (e) => {
    e.preventDefault();
    if (!chatInput.trim()) return;

    const userMsg = chatInput;
    setChatInput('');
    setChatHistory(prev => [...prev, { sender: 'user', text: userMsg }]);

    try {
      const res = await fetch(getApiUrl('/api/assistant/chat'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: userMsg })
      });

      if (res.ok) {
        const data = await res.json();
        setChatHistory(prev => [...prev, { sender: 'bot', text: data.response }]);
      }
    } catch (err) {
      setChatHistory(prev => [...prev, { sender: 'bot', text: 'Error contacting server assistant.' }]);
    }
  };

  // --- LOGIN MOCK OVERLAY (IF NOT AUTHENTICATED) ---
  if (!currentUser) {
    return (
      <div className="login-screen">
        <div className="glass-panel login-card">
          <div className="login-icon-box">
            <Lightbulb className="logo-icon" size={32} />
          </div>
          <h2 className="logo-text" style={{ fontSize: '1.75rem', marginBottom: '0.5rem' }}>Innovation Hub</h2>
          <p className="text-muted" style={{ marginBottom: '2rem', fontSize: '0.9rem' }}>
            Internal Ideas & Assistant Management Portal
          </p>

          <form onSubmit={handleLoginSubmit}>
            <div className="form-group" style={{ textAlign: 'left' }}>
              <label>Employee ID</label>
              <input 
                type="text" 
                placeholder="E.g., EMP429" 
                value={loginId} 
                onChange={(e) => setLoginId(e.target.value)} 
                required 
              />
            </div>
            
            <div className="form-group" style={{ textAlign: 'left' }}>
              <label>Corporate Email</label>
              <input 
                type="email" 
                placeholder="E.g., harika@company.com" 
                value={loginEmail} 
                onChange={(e) => setLoginEmail(e.target.value)} 
                required 
              />
            </div>

            <div className="form-group" style={{ textAlign: 'left' }}>
              <label>Full Name</label>
              <input 
                type="text" 
                placeholder="E.g., Harika Vanapalli" 
                value={loginName} 
                onChange={(e) => setLoginName(e.target.value)} 
                required 
              />
            </div>

            <div className="form-group" style={{ textAlign: 'left' }}>
              <label>Role Simulation Profile</label>
              <select value={loginRole} onChange={(e) => setLoginRole(e.target.value)}>
                <option value="regular">Regular Employee</option>
                <option value="reviewer">Department Reviewer / Approver</option>
                <option value="admin">System Admin</option>
              </select>
            </div>

            <button type="submit" className="btn btn-primary" style={{ width: '100%', marginTop: '1rem' }}>
              Access Innovation Portal
            </button>
          </form>
        </div>
      </div>
    );
  }

  // --- CORE PORTAL DASHBOARD MAIN LAYOUT ---
  return (
    <div className="app-container">
      
      {/* 1. LEFT NAVIGATION SIDEBAR */}
      <aside className="sidebar">
        <div className="logo-container">
          <Lightbulb className="logo-icon" size={24} />
          <span className="logo-text">Innovation Hub</span>
        </div>

        <nav>
          <ul className="nav-links">
            <li 
              className={`nav-item ${activeTab === 'dashboard' ? 'active' : ''}`}
              onClick={() => { setActiveTab('dashboard'); setSelectedIdeaId(null); setDuplicateWarning(null); }}
            >
              <LayoutDashboard className="nav-icon" />
              <span>Dashboard</span>
            </li>
            
            <li 
              className={`nav-item ${activeTab === 'submit' ? 'active' : ''}`}
              onClick={() => { setActiveTab('submit'); setDuplicateWarning(null); }}
            >
              <PlusCircle className="nav-icon" />
              <span>Submit Idea</span>
            </li>
            
            {(currentUser.role === 'reviewer' || currentUser.role === 'admin') && (
              <li 
                className={`nav-item ${activeTab === 'reviewer' ? 'active' : ''}`}
                onClick={() => { setActiveTab('reviewer'); setSelectedIdeaId(null); setDuplicateWarning(null); }}
              >
                <ShieldAlert className="nav-icon" />
                <span>Reviewer Console</span>
              </li>
            )}
            
            <li 
              className={`nav-item ${notificationOpen ? 'active' : ''}`}
              onClick={() => setNotificationOpen(!notificationOpen)}
            >
              <Bell className="nav-icon" />
              <span>Notifications ({notifications.length})</span>
            </li>
          </ul>
        </nav>

        <div className="user-profile-section">
          <div className="profile-info">
            <div className="profile-avatar">
              {currentUser.name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0,2)}
            </div>
            <div className="profile-details">
              <span className="profile-name" title={currentUser.name}>{currentUser.name}</span>
              <span className="profile-role">{currentUser.role}</span>
            </div>
          </div>
          
          <button onClick={handleLogout} className="btn btn-secondary btn-danger flex-align" style={{ padding: '0.5rem 1rem', width: '100%', fontSize: '0.85rem' }}>
            <LogOut size={14} />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* 2. DYNAMIC NOTIFICATIONS LOG DRAWER */}
      <div className={`notification-drawer ${notificationOpen ? 'open' : ''}`}>
        <div className="flex-between mb-4" style={{ borderBottom: '1px solid var(--glass-border)', paddingBottom: '0.75rem' }}>
          <h3 className="flex-align font-bold">
            <Bell size={18} className="text-danger" />
            <span>Alert Center</span>
          </h3>
          <button className="chat-close-btn" onClick={() => setNotificationOpen(false)}>×</button>
        </div>

        <div className="mb-4">
          <button 
            onClick={handleTriggerNotificationsScan} 
            className="btn btn-secondary flex-align" 
            style={{ width: '100%', fontSize: '0.8rem', padding: '0.5rem' }}
          >
            <RefreshCw size={14} />
            <span>Scan 5-Day Stalled Projects</span>
          </button>
        </div>

        <div className="notification-feed">
          {notifications.length === 0 ? (
            <p className="text-muted" style={{ fontSize: '0.85rem', textAlign: 'center', marginTop: '2rem' }}>
              No stalled alerts active. All in-progress projects are updated!
            </p>
          ) : (
            notifications.map((n, idx) => (
              <div key={idx} className="notification-alert-card stalled">
                <div className="flex-between font-bold" style={{ marginBottom: '0.25rem', color: '#f87171' }}>
                  <span>Stalled Project Alert!</span>
                  <span style={{ fontSize: '0.7rem' }}>{new Date(n.timestamp).toLocaleDateString()}</span>
                </div>
                <p style={{ fontWeight: 600, marginBottom: '0.25rem' }}>Idea: "{n.idea_title}"</p>
                <p style={{ color: 'var(--text-secondary)' }}>{n.message}</p>
              </div>
            ))
          )}
        </div>
      </div>

      {/* 3. FLOATING AI ASSISTANT CHAT DRAWER */}
      <div className={`chat-drawer ${chatOpen ? 'open' : ''}`}>
        <div className="chat-header">
          <div className="chat-header-title">
            <MessageSquareCode size={20} className="logo-icon" />
            <span>AI Innovation Assistant</span>
          </div>
          <button className="chat-close-btn" onClick={() => setChatOpen(false)}>×</button>
        </div>
        
        <div className="chat-messages">
          {chatHistory.map((chat, idx) => (
            <div key={idx} className={`chat-bubble ${chat.sender}`}>
              <div style={{ whiteSpace: 'pre-line' }}>
                {chat.text}
              </div>
            </div>
          ))}
          <div ref={chatEndRef} />
        </div>

        <form onSubmit={handleChatSend} className="chat-input-bar">
          <input 
            type="text" 
            placeholder="Ask about ideas, stats, in-progress..." 
            value={chatInput}
            onChange={(e) => setChatInput(e.target.value)}
            className="chat-input"
          />
          <button type="submit" className="chat-send-btn">
            <Send size={18} />
          </button>
        </form>
      </div>

      {/* Floating Chat Button */}
      <button className="chat-toggle-btn" onClick={() => setChatOpen(!chatOpen)}>
        <MessageSquareCode size={28} />
        <div className="chat-toggle-pulse" />
      </button>

      {/* 4. MAIN CENTRAL PANEL ROUTING */}
      <main className="main-content">
        
        {/* TAB: DASHBOARD VIEW */}
        {activeTab === 'dashboard' && !selectedIdeaId && (
          <div>
            <div className="page-header">
              <h1 className="page-title">Innovation Hub</h1>
              <p className="page-subtitle">Track, search, and collaborate on shared department concepts</p>
            </div>

            {/* A. Dynamic Stat Cards */}
            <div className="stats-grid">
              <div className="stat-card glass-panel stat-all">
                <span className="stat-label">Total Ideas</span>
                <span className="stat-val">{stats.total}</span>
              </div>
              <div className="stat-card glass-panel stat-new">
                <span className="stat-label">New / Submitted</span>
                <span className="stat-val">{stats.new}</span>
              </div>
              <div className="stat-card glass-panel stat-review">
                <span className="stat-label">Under Review</span>
                <span className="stat-val">{stats.review}</span>
              </div>
              <div className="stat-card glass-panel stat-progress">
                <span className="stat-label">In Progress</span>
                <span className="stat-val">{stats.progress}</span>
              </div>
              <div className="stat-card glass-panel stat-approved">
                <span className="stat-label">Approved</span>
                <span className="stat-val">{stats.approved}</span>
              </div>
              <div className="stat-card glass-panel stat-completed">
                <span className="stat-label">Completed</span>
                <span className="stat-val">{stats.completed}</span>
              </div>
            </div>

            {/* B. Filters Console */}
            <div className="glass-panel" style={{ padding: '1.25rem 1.5rem' }}>
              <div className="filter-panel">
                <div className="filter-input flex-align" style={{ background: 'rgba(3, 7, 18, 0.4)', borderRadius: '0.75rem', paddingLeft: '1rem', border: '1px solid var(--glass-border)' }}>
                  <Search size={16} className="text-muted" />
                  <input 
                    type="text" 
                    placeholder="Search keywords..." 
                    value={filterSearch} 
                    onChange={(e) => setFilterSearch(e.target.value)}
                    style={{ border: 'none', background: 'none', width: '100%' }}
                  />
                </div>

                <select 
                  className="filter-select"
                  value={filterStatus}
                  onChange={(e) => setFilterStatus(e.target.value)}
                >
                  <option value="">All Statuses</option>
                  <option value="New / Submitted">New / Submitted</option>
                  <option value="Under Review">Under Review</option>
                  <option value="Approved">Approved</option>
                  <option value="Rejected">Rejected</option>
                  <option value="In Progress">In Progress</option>
                  <option value="Completed">Completed</option>
                  <option value="On Hold">On Hold</option>
                </select>

                <select 
                  className="filter-select"
                  value={filterCategory}
                  onChange={(e) => setFilterCategory(e.target.value)}
                >
                  <option value="">All Categories</option>
                  <option value="Process Improvement">Process Improvement</option>
                  <option value="Customer Experience">Customer Experience</option>
                  <option value="AI">AI</option>
                  <option value="General">General</option>
                </select>

                <input 
                  type="text" 
                  placeholder="Owner Employee ID..." 
                  className="filter-select"
                  value={filterOwner}
                  onChange={(e) => setFilterOwner(e.target.value)}
                  style={{ minWidth: '160px' }}
                />
              </div>

              {/* C. Dynamic Data Grid Table */}
              <div className="table-container">
                {ideas.length === 0 ? (
                  <div style={{ padding: '3rem', textPosition: 'center', textAlign: 'center' }}>
                    <p className="text-muted">No ideas found matching search filters.</p>
                  </div>
                ) : (
                  <table>
                    <thead>
                      <tr>
                        <th>Title / Abstract</th>
                        <th>Owner (ID)</th>
                        <th>Status</th>
                        <th>Category</th>
                        <th>Last Update</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ideas.map((idea) => {
                        // Formulate badge class name based on state
                        let badgeClass = 'new';
                        if (idea.status === 'Under Review') badgeClass = 'review';
                        if (idea.status === 'Approved') badgeClass = 'approved';
                        if (idea.status === 'Rejected') badgeClass = 'rejected';
                        if (idea.status === 'In Progress') badgeClass = 'progress';
                        if (idea.status === 'Completed') badgeClass = 'completed';
                        if (idea.status === 'On Hold') badgeClass = 'hold';

                        return (
                          <tr 
                            key={idea.id} 
                            style={{ cursor: 'pointer' }} 
                            onClick={() => { setSelectedIdeaId(idea.id); setActiveTab('detail'); }}
                          >
                            <td>
                              <div style={{ fontWeight: 700, fontSize: '1rem', color: 'var(--text-primary)' }}>{idea.title}</div>
                              <div style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginTop: '0.2rem' }}>{idea.abstract}</div>
                            </td>
                            <td>
                              <div style={{ fontWeight: 500 }}>{idea.owner_id}</div>
                            </td>
                            <td>
                              <span className={`status-badge ${badgeClass}`}>{idea.status}</span>
                            </td>
                            <td>
                              <span className="tag-chip">{idea.category}</span>
                            </td>
                            <td style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                              {new Date(idea.updated_at).toLocaleDateString()}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB: SUBMIT IDEA FORM */}
        {activeTab === 'submit' && (
          <div style={{ maxWidth: '800px', margin: '0 auto' }}>
            <div className="page-header">
              <h1 className="page-title">Submit a New Idea</h1>
              <p className="page-subtitle">Submit your idea for review. The system checks duplicates automatically before publishing.</p>
            </div>

            {/* DUPLICATE WARNING CONSOLE WIZARD */}
            {duplicateWarning && (
              <div className="duplicate-warning-box">
                <div className="warning-header">
                  <AlertTriangle size={24} />
                  <div>
                    <h3 style={{ fontSize: '1.15rem' }}>Possible Duplicate Detected!</h3>
                    <p style={{ fontSize: '0.85rem', fontWeight: 500, color: 'var(--text-secondary)' }}>
                      The TF-IDF engine found matches exceeding the 75% similarity threshold.
                    </p>
                  </div>
                </div>

                <div className="mb-4">
                  {duplicateWarning.similar_ideas.map((match) => (
                    <div key={match.id} className="duplicate-card-item">
                      <div className="flex-between font-bold" style={{ marginBottom: '0.25rem' }}>
                        <span style={{ fontSize: '0.95rem' }}>{match.title}</span>
                        <span className="text-danger" style={{ fontSize: '0.85rem' }}>Match Confidence: {int(match.score * 100)}%</span>
                      </div>
                      <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '0.5rem' }}>
                        Owner: `{match.owner_id}` | Status: <span style={{ fontWeight: 600 }}>{match.status}</span>
                      </p>
                      <p style={{ fontSize: '0.8rem', fontStyle: 'italic' }}>"{match.abstract}"</p>
                      
                      <div className="mt-4">
                        <button 
                          onClick={() => { setSelectedIdeaId(match.id); setActiveTab('detail'); setDuplicateWarning(null); }}
                          className="btn btn-secondary flex-align" 
                          style={{ fontSize: '0.75rem', padding: '0.35rem 0.75rem' }}
                        >
                          <Users size={12} />
                          <span>View Existing Idea & Request Collaboration</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="button-row">
                  <button onClick={() => handleIdeaSubmit(null, true)} className="btn btn-danger flex-align">
                    <span>Force Submit Anyway</span>
                  </button>
                  
                  <button onClick={() => setDuplicateWarning(null)} className="btn btn-secondary">
                    <span>Go Back & Revise Abstract</span>
                  </button>
                </div>
              </div>
            )}

            {!duplicateWarning && (
              <form onSubmit={handleIdeaSubmit} className="glass-panel">
                <div className="form-group">
                  <label>Title / Short Abstract</label>
                  <input 
                    type="text" 
                    placeholder="E.g., Automated Client Onboarding Pipeline" 
                    value={formTitle}
                    onChange={(e) => setFormTitle(e.target.value)}
                    required
                  />
                </div>

                <div className="form-group">
                  <label>Abstract Summary (1-2 sentences)</label>
                  <input 
                    type="text" 
                    placeholder="Brief description summarizing key innovation goals..." 
                    value={formAbstract}
                    onChange={(e) => setFormAbstract(e.target.value)}
                    required
                  />
                </div>

                <div className="form-group">
                  <label>Detailed Idea Description</label>
                  <textarea 
                    rows={6}
                    placeholder="Deeply explain the technical workflows, problem statements, expected gains, and resources needed..." 
                    value={formDesc}
                    onChange={(e) => setFormDesc(e.target.value)}
                    required
                  />
                </div>

                <div className="form-group">
                  <label>Idea Category</label>
                  <select value={formCategory} onChange={(e) => setFormCategory(e.target.value)}>
                    <option value="Process Improvement">Process Improvement</option>
                    <option value="Customer Experience">Customer Experience</option>
                    <option value="AI">AI</option>
                    <option value="General">General</option>
                  </select>
                </div>

                <div className="button-row">
                  <button type="submit" className="btn btn-primary flex-align">
                    <PlusCircle size={16} />
                    <span>Verify & Submit Idea</span>
                  </button>
                  
                  <button type="button" onClick={() => { setActiveTab('dashboard'); }} className="btn btn-secondary">
                    <span>Cancel</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        )}

        {/* TAB: REVIEWER / APPROVER CONSOLE */}
        {activeTab === 'reviewer' && (currentUser.role === 'reviewer' || currentUser.role === 'admin') && (
          <div>
            <div className="page-header">
              <h1 className="page-title">Approver Desk</h1>
              <p className="page-subtitle">Review new employee innovations, transition status, and assign tasks.</p>
            </div>

            <div className="glass-panel">
              <div className="table-container">
                {ideas.filter(idea => idea.status === 'New / Submitted' || idea.status === 'Under Review').length === 0 ? (
                  <div style={{ padding: '3rem', textAlign: 'center' }}>
                    <p className="text-muted">No ideas awaiting review at this time. Good job!</p>
                  </div>
                ) : (
                  <table>
                    <thead>
                      <tr>
                        <th>Title / Abstract</th>
                        <th>Owner</th>
                        <th>Current Status</th>
                        <th>Category</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ideas
                        .filter(idea => idea.status === 'New / Submitted' || idea.status === 'Under Review')
                        .map((idea) => (
                          <tr key={idea.id}>
                            <td>
                              <div style={{ fontWeight: 700 }}>{idea.title}</div>
                              <div style={{ color: 'var(--text-secondary)', fontSize: '0.8rem' }}>{idea.abstract}</div>
                            </td>
                            <td>{idea.owner_id}</td>
                            <td>
                              <span className={`status-badge ${idea.status === 'New / Submitted' ? 'new' : 'review'}`}>
                                {idea.status}
                              </span>
                            </td>
                            <td><span className="tag-chip">{idea.category}</span></td>
                            <td>
                              <button 
                                onClick={() => { setSelectedIdeaId(idea.id); setActiveTab('detail'); }}
                                className="btn btn-secondary flex-align"
                                style={{ fontSize: '0.8rem', padding: '0.35rem 0.75rem' }}
                              >
                                <span>Inspect & Audit</span>
                              </button>
                            </td>
                          </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB: IDEA DETAIL PAGE */}
        {activeTab === 'detail' && ideaDetail && (
          <div style={{ maxWidth: '900px', margin: '0 auto' }}>
            
            <button 
              onClick={() => { setActiveTab('dashboard'); setSelectedIdeaId(null); }} 
              className="btn btn-secondary flex-align mb-4"
              style={{ fontSize: '0.85rem', padding: '0.5rem 1rem' }}
            >
              <ArrowLeft size={14} />
              <span>Back to Board</span>
            </button>

            {/* A. Main Details Panel */}
            <div className="glass-panel">
              <div className="flex-between mb-4">
                <span className="tag-chip" style={{ fontSize: '0.85rem', padding: '0.25rem 0.75rem' }}>{ideaDetail.category}</span>
                
                {/* Dynamically Styled Badge */}
                <span className={`status-badge ${
                  ideaDetail.status === 'New / Submitted' ? 'new' :
                  ideaDetail.status === 'Under Review' ? 'review' :
                  ideaDetail.status === 'Approved' ? 'approved' :
                  ideaDetail.status === 'Rejected' ? 'rejected' :
                  ideaDetail.status === 'In Progress' ? 'progress' :
                  ideaDetail.status === 'Completed' ? 'completed' : 'hold'
                }`} style={{ fontSize: '0.9rem', padding: '0.35rem 1rem' }}>
                  {ideaDetail.status}
                </span>
              </div>

              <h1 style={{ fontSize: '1.75rem', fontWeight: 800, marginBottom: '0.75rem', letterSpacing: '-0.02em' }}>
                {ideaDetail.title}
              </h1>

              <div style={{ display: 'flex', gap: '2rem', flexWrap: 'wrap', marginBottom: '2rem', fontSize: '0.85rem', color: 'var(--text-muted)', borderBottom: '1px solid var(--glass-border)', paddingBottom: '1rem' }}>
                <div>Owner: <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{ideaDetail.owner_id}</span></div>
                {ideaDetail.reviewer_id && (
                  <div>Assigned Reviewer: <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{ideaDetail.reviewer_id}</span></div>
                )}
                <div>Submitted: <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{new Date(ideaDetail.created_at).toLocaleString()}</span></div>
                <div>Last Active: <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{new Date(ideaDetail.updated_at).toLocaleString()}</span></div>
              </div>

              <div className="mb-4">
                <h3 style={{ fontSize: '1.1rem', fontWeight: 700, marginBottom: '0.5rem' }}>Abstract</h3>
                <p style={{ color: 'var(--text-secondary)', fontStyle: 'italic', background: 'rgba(0,0,0,0.15)', padding: '1rem', borderRadius: '0.5rem' }}>
                  "{ideaDetail.abstract}"
                </p>
              </div>

              <div className="mb-4">
                <h3 style={{ fontSize: '1.1rem', fontWeight: 700, marginBottom: '0.5rem' }}>Detailed Context</h3>
                <p style={{ color: 'var(--text-primary)', whiteSpace: 'pre-line', fontSize: '0.95rem', lineHeight: '1.6' }}>
                  {ideaDetail.description}
                </p>
              </div>

              {/* Collaboration Request Trigger Button */}
              {ideaDetail.owner_id !== currentUser.employee_id && (
                <div style={{ marginTop: '2rem', borderTop: '1px solid var(--glass-border)', paddingTop: '1.5rem' }}>
                  {!collabRequestOpen ? (
                    <button onClick={() => setCollabRequestOpen(true)} className="btn btn-primary flex-align">
                      <Users size={16} />
                      <span>Request to Join Team & Collaborate</span>
                    </button>
                  ) : (
                    <form onSubmit={handleCollaborationRequest} className="glass-panel" style={{ marginTop: '1rem', background: 'rgba(255,255,255,0.01)' }}>
                      <div className="form-group">
                        <label>Collaboration Message</label>
                        <textarea 
                          rows={3} 
                          placeholder="Draft a brief intro explaining what expertise you bring to this innovation area..." 
                          value={collabMessage} 
                          onChange={(e) => setCollabMessage(e.target.value)}
                          required
                        />
                      </div>
                      <div className="button-row">
                        <button type="submit" className="btn btn-primary">Send Proposal</button>
                        <button type="button" onClick={() => setCollabRequestOpen(false)} className="btn btn-secondary">Cancel</button>
                      </div>
                    </form>
                  )}
                </div>
              )}
            </div>

            {/* B. Specialized Reviewer Console Overlay */}
            {(currentUser.role === 'reviewer' || currentUser.role === 'admin') && (
              <div className="glass-panel" style={{ border: '1px dashed var(--glass-border-focus)' }}>
                <h3 className="flex-align font-bold mb-4" style={{ color: 'var(--primary)' }}>
                  <ShieldAlert size={18} />
                  <span>Reviewer Controls Console</span>
                </h3>

                <div className="form-group">
                  <label>Audit Feedback / Decisions notes</label>
                  <textarea 
                    rows={3} 
                    placeholder="Input reasoning for approving, rejecting, or requesting modifications..." 
                    value={reviewerFeedback}
                    onChange={(e) => setReviewerFeedback(e.target.value)}
                  />
                </div>

                <div className="button-row" style={{ flexWrap: 'wrap' }}>
                  <button onClick={() => handleStatusTransition('Under Review')} className="btn btn-secondary flex-align">
                    <Clock size={14} className="text-review" />
                    <span>Under Review</span>
                  </button>
                  
                  <button onClick={() => handleStatusTransition('Approved')} className="btn btn-secondary flex-align">
                    <CheckCircle size={14} className="text-success" />
                    <span>Approve</span>
                  </button>
                  
                  <button onClick={() => handleStatusTransition('In Progress')} className="btn btn-secondary flex-align">
                    <RefreshCw size={14} className="text-success" />
                    <span>Set In Progress</span>
                  </button>

                  <button onClick={() => handleStatusTransition('Completed')} className="btn btn-secondary flex-align">
                    <CheckCircle size={14} className="text-success" />
                    <span>Complete Project</span>
                  </button>

                  <button onClick={() => handleStatusTransition('On Hold')} className="btn btn-secondary flex-align">
                    <Clock size={14} className="text-muted" />
                    <span>Put On Hold</span>
                  </button>
                  
                  <button onClick={() => handleStatusTransition('Rejected')} className="btn btn-danger flex-align">
                    <XCircle size={14} />
                    <span>Reject</span>
                  </button>
                </div>
              </div>
            )}

            {/* C. History Audit Timeline & Comments Feed */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '2rem' }}>
              
              {/* Timeline segment */}
              <div className="glass-panel">
                <h3 className="font-bold flex-align" style={{ borderBottom: '1px solid var(--glass-border)', paddingBottom: '0.75rem' }}>
                  <Clock size={16} />
                  <span>Audit Trail Timeline</span>
                </h3>

                <div className="history-timeline">
                  {ideaDetail.history.length === 0 ? (
                    <p className="text-muted" style={{ fontSize: '0.85rem' }}>No status history active.</p>
                  ) : (
                    ideaDetail.history.map((log) => (
                      <div key={log.id} className="timeline-item">
                        <div className="timeline-dot" />
                        <div style={{ fontSize: '0.85rem', fontWeight: 700 }}>
                          {log.old_status} → <span style={{ color: 'var(--primary)' }}>{log.new_status}</span>
                        </div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', margin: '0.15rem 0' }}>
                          Updated by: `{log.changed_by}` | {new Date(log.created_at).toLocaleString()}
                        </div>
                        <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '0.25rem' }}>
                          "{log.feedback}"
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Comments Feed segment */}
              <div className="glass-panel">
                <h3 className="font-bold flex-align" style={{ borderBottom: '1px solid var(--glass-border)', paddingBottom: '0.75rem' }}>
                  <MessageSquareCode size={16} />
                  <span>Comments & Collaboration Board</span>
                </h3>

                <form onSubmit={handleAddComment} className="mt-4 mb-4">
                  <div className="form-group">
                    <input 
                      type="text" 
                      placeholder="Write comment or notes..." 
                      value={newComment} 
                      onChange={(e) => setNewComment(e.target.value)} 
                      required 
                    />
                  </div>
                  <button type="submit" className="btn btn-secondary flex-align" style={{ width: '100%', fontSize: '0.85rem' }}>
                    <span>Post Comment</span>
                  </button>
                </form>

                <div className="comment-feed">
                  {ideaDetail.comments.length === 0 ? (
                    <p className="text-muted" style={{ fontSize: '0.85rem', textAlign: 'center', marginTop: '2rem' }}>
                      No comments posted yet.
                    </p>
                  ) : (
                    ideaDetail.comments.map((comment) => (
                      <div key={comment.id} className="comment-card">
                        <div className="comment-meta">
                          <span style={{ fontWeight: 700 }}>Author: `{comment.author_id}`</span>
                          <span>{new Date(comment.created_at).toLocaleDateString()}</span>
                        </div>
                        <p style={{ fontSize: '0.85rem', color: 'var(--text-primary)', whiteSpace: 'pre-line' }}>
                          {comment.content}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </div>

            </div>

          </div>
        )}

      </main>

    </div>
  );
}

// Inline helper to render int
function int(val) {
  return Math.round(val);
}
