import React, { useState, useEffect, useRef } from 'react';
import {
  Lightbulb, LayoutDashboard, PlusCircle, ShieldAlert, Bell,
  MessageSquareCode, LogOut, User, Search, Filter, Calendar,
  ArrowLeft, CheckCircle, XCircle, Clock, Users, Send, AlertTriangle, RefreshCw, Copy,
  Lock, Unlock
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
  const [loginDomain, setLoginDomain] = useState('DevOps');
  const [isLoginView, setIsLoginView] = useState(true);

  // Onboarding screen state
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [onboardingStep, setOnboardingStep] = useState(1);

  // --- CORE UI LAYOUT STATE ---
  const [activeTab, setActiveTab] = useState(() => {
    const saved = localStorage.getItem('user');
    if (saved) {
      const user = JSON.parse(saved);
      if (user.role === 'admin') return 'dashboard';
      if (user.role === 'reviewer') return 'reviewer';
      return 'my_ideas';
    }
    return 'dashboard';
  });
  const [selectedIdeaId, setSelectedIdeaId] = useState(null);
  const [notificationOpen, setNotificationOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);

  // --- DATA STATES ---
  const [ideas, setIdeas] = useState([]);
  const [stats, setStats] = useState({ total: 0, new: 0, review: 0, approved: 0, rejected: 0, progress: 0, completed: 0, on_hold: 0, duplicate: 0, incorrect_categorization: 0 });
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
  const [formContribution, setFormContribution] = useState('Individual');
  const [formTeamName, setFormTeamName] = useState('');
  const [formDomainTag, setFormDomainTag] = useState('DevOps');
  const [formJustification, setFormJustification] = useState('');

  // Abstract Submission Tab Form States
  const [abstractIdeaId, setAbstractIdeaId] = useState('');
  const [abstractFileName, setAbstractFileName] = useState('');
  const [abstractFeedbackMessage, setAbstractFeedbackMessage] = useState('');
  const [selectedCorrectDomain, setSelectedCorrectDomain] = useState('');
  const [abstractReviewFeedback, setAbstractReviewFeedback] = useState('');

  // Duplicate check warning state
  const [duplicateWarning, setDuplicateWarning] = useState(null);

  // Reviewer Dashboard Stats
  const [reviewerStats, setReviewerStats] = useState({
    total_ideas: 0,
    total_abstracts: 0,
    reviewed_ideas: 0,
    reviewed_abstracts: 0,
    pending_ideas: 0,
    pending_abstracts: 0
  });

  // Admin User Management State
  const [usersList, setUsersList] = useState([]);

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
      if (currentUser?.role === 'regular') {
        queryParams.push(`owner_id=${encodeURIComponent(currentUser.employee_id)}`);
      } else if (filterOwner) {
        queryParams.push(`owner_id=${encodeURIComponent(filterOwner)}`);
      }

      if (currentUser?.role === 'reviewer') {
        queryParams.push(`role=reviewer`);
        queryParams.push(`reviewer_id=${encodeURIComponent(currentUser.employee_id)}`);
      }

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
  const [notificationsFetchTrigger, setNotificationsFetchTrigger] = useState(0);
  const fetchNotifications = async () => {
    try {
      const res = await fetch(getApiUrl('/api/notifications'));
      if (res.ok) {
        const data = await res.json();
        // Filter notifications based on currentUser email
        const filtered = data.filter(n => n.owner_email === currentUser?.email);
        setNotifications(filtered);
      }
    } catch (err) {
      console.error("Error loading notifications:", err);
    }
  };

  // Fetch reviewer stats
  const fetchReviewerStats = async () => {
    if (!currentUser || currentUser.role !== 'reviewer') return;
    try {
      const res = await fetch(getApiUrl(`/api/reviewer/${currentUser.employee_id}/dashboard`));
      if (res.ok) {
        const data = await res.json();
        setReviewerStats(data);
      }
    } catch (err) {
      console.error("Error loading reviewer dashboard:", err);
    }
  };

  // Fetch users list (admin only)
  const fetchUsersList = async () => {
    if (!currentUser || currentUser.role !== 'admin') return;
    try {
      const res = await fetch(getApiUrl('/api/admin/users'));
      if (res.ok) {
        const data = await res.json();
        setUsersList(data);
      }
    } catch (err) {
      console.error("Error loading users list:", err);
    }
  };

  // Update a user's role and domain (admin only)
  const updateUserRoleAndDomain = async (empId, newRole, newDomain) => {
    try {
      const res = await fetch(getApiUrl(`/api/admin/users/${empId}/role`), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: newRole, domain: newDomain })
      });
      if (res.ok) {
        // Refresh users list
        fetchUsersList();
        // If the updated user is the current user, update local storage/state too
        if (currentUser && currentUser.employee_id === empId) {
          const updatedUser = { ...currentUser, role: newRole, domain: newDomain };
          setCurrentUser(updatedUser);
          localStorage.setItem('user', JSON.stringify(updatedUser));
        }
        alert(`User ${empId} successfully updated!`);
      } else {
        alert("Failed to update user privileges.");
      }
    } catch (err) {
      console.error("Error updating user privileges:", err);
    }
  };

  // Fetch specific idea details
  const fetchIdeaDetail = async (id) => {
    if (!id) return;
    try {
      let detailUrl = `/api/ideas/${id}`;
      if (currentUser?.role === 'reviewer') {
        detailUrl += `?role=reviewer`;
      }
      const res = await fetch(getApiUrl(detailUrl));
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
      if (currentUser.role === 'reviewer') {
        fetchReviewerStats();
      }
    }
  }, [currentUser, filterStatus, filterCategory, filterSearch, filterOwner]);

  useEffect(() => {
    if (activeTab === 'reviewer_dashboard') {
      fetchReviewerStats();
    }
    if (activeTab === 'user_management') {
      fetchUsersList();
    }
  }, [activeTab]);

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
    if (!loginId) return;
    if (!isLoginView && (!loginEmail || !loginName)) return;

    try {
      const res = await fetch(getApiUrl('/api/auth/login'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          employee_id: loginId,
          email: isLoginView ? undefined : loginEmail,
          name: isLoginView ? undefined : loginName,
          role: isLoginView ? undefined : loginRole,
          domain: isLoginView ? undefined : loginDomain
        })
      });

      if (res.ok) {
        const userData = await res.json();
        setCurrentUser(userData);
        localStorage.setItem('user', JSON.stringify(userData));
        if (userData.role === 'admin') {
          setActiveTab('dashboard');
        } else if (userData.role === 'reviewer') {
          setActiveTab('reviewer');
        } else {
          setActiveTab('my_ideas');
        }
        if (userData.is_first_login) {
          setShowOnboarding(true);
          setOnboardingStep(1);
        }
      } else {
        const errorData = await res.json();
        alert(errorData.detail || "Authentication failed.");
      }
    } catch (err) {
      alert("Backend connection failed! Ensure FastAPI container is running.");
      console.error("Login failure:", err);
    }
  };

  // Onboarding dismissing Action
  const handleDismissOnboarding = async () => {
    try {
      const res = await fetch(getApiUrl('/api/auth/dismiss-onboarding'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ employee_id: currentUser.employee_id })
      });
      if (res.ok) {
        setShowOnboarding(false);
        const updated = { ...currentUser, is_first_login: false };
        setCurrentUser(updated);
        localStorage.setItem('user', JSON.stringify(updated));
      }
    } catch (err) {
      console.error("Error dismissing onboarding:", err);
      setShowOnboarding(false);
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
          contribution_type: formContribution,
          team_name: formContribution === 'Team' ? formTeamName : null,
          domain_tag: formDomainTag,
          force_submit: force,
          justification: formJustification || null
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
          setFormContribution('Individual');
          setFormTeamName('');
          setFormDomainTag('DevOps');
          setFormJustification('');
          setDuplicateWarning(null);
          setActiveTab(currentUser?.role === 'admin' ? 'dashboard' : (currentUser?.role === 'reviewer' ? 'reviewer' : 'my_ideas'));
          fetchIdeasAndStats();
        }
      }
    } catch (err) {
      console.error("Submit failure:", err);
    }
  };

  // Abstract Submission Action
  const handleAbstractSubmit = async (e) => {
    e.preventDefault();
    if (!abstractIdeaId || !abstractFileName) return;

    try {
      const res = await fetch(getApiUrl(`/api/ideas/${abstractIdeaId}/abstract?file_name=${encodeURIComponent(abstractFileName)}`), {
        method: 'POST'
      });

      if (res.ok) {
        setAbstractFeedbackMessage(`Abstract document "${abstractFileName}" uploaded successfully! Under Review.`);
        setAbstractFileName('');
        setAbstractIdeaId('');
        fetchIdeasAndStats();
        setTimeout(() => {
          setAbstractFeedbackMessage('');
          setActiveTab(currentUser?.role === 'admin' ? 'dashboard' : (currentUser?.role === 'reviewer' ? 'reviewer' : 'my_ideas'));
        }, 3000);
      } else {
        const errData = await res.json();
        alert(errData.detail || "Failed to upload abstract.");
      }
    } catch (err) {
      console.error("Abstract upload failed:", err);
    }
  };

  // Abstract Review evaluation Action
  const handleAbstractReview = async (status) => {
    if (!selectedIdeaId) return;

    try {
      const res = await fetch(getApiUrl(`/api/ideas/${selectedIdeaId}/abstract/review`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: status,
          changed_by: currentUser.employee_id,
          feedback: abstractReviewFeedback || undefined
        })
      });

      if (res.ok) {
        setAbstractReviewFeedback('');
        fetchIdeaDetail(selectedIdeaId);
        fetchIdeasAndStats();
        alert(`Abstract ${status === 'Approved' ? 'Approved' : 'Rejected'} successfully!`);
      }
    } catch (err) {
      console.error("Abstract review failed:", err);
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
  const handleStatusTransition = async (newStatus, newDomainTag = null) => {
    if (!selectedIdeaId) return;

    try {
      const res = await fetch(getApiUrl(`/api/ideas/${selectedIdeaId}/status`), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          new_status: newStatus,
          changed_by: currentUser.employee_id,
          feedback: reviewerFeedback || undefined,
          new_domain_tag: newDomainTag || undefined
        })
      });

      if (res.ok) {
        setReviewerFeedback('');
        setSelectedCorrectDomain('');
        if (newStatus === 'Incorrect Categorization') {
          alert(`Idea successfully marked as Incorrect Categorization and routed to the ${newDomainTag} domain!`);
          setSelectedIdeaId(null);
          setActiveTab(currentUser?.role === 'reviewer' ? 'reviewer' : 'dashboard');
        } else {
          fetchIdeaDetail(selectedIdeaId);
        }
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
            <div className="flex-between mb-4" style={{ gap: '1rem' }}>
              <button
                type="button"
                className={`btn ${isLoginView ? 'btn-primary' : 'btn-secondary'}`}
                style={{ flex: 1 }}
                onClick={() => setIsLoginView(true)}
              >
                Login
              </button>
              <button
                type="button"
                className={`btn ${!isLoginView ? 'btn-primary' : 'btn-secondary'}`}
                style={{ flex: 1 }}
                onClick={() => setIsLoginView(false)}
              >
                Register
              </button>
            </div>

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

            {!isLoginView && (
              <>
                <div className="form-group" style={{ textAlign: 'left' }}>
                  <label>Corporate Email</label>
                  <input
                    type="email"
                    placeholder="E.g., [EMAIL_ADDRESS]"
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    required
                  />
                </div>

                <div className="form-group" style={{ textAlign: 'left' }}>
                  <label>Full Name</label>
                  <input
                    type="text"
                    placeholder="E.g., First Name Last Name"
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

                {loginRole === 'reviewer' && (
                  <div className="form-group" style={{ textAlign: 'left' }}>
                    <label>Department Domain Focus</label>
                    <select value={loginDomain} onChange={(e) => setLoginDomain(e.target.value)}>
                      <option value="DevOps">DevOps Systems</option>
                      <option value="Pega">Pega Automation</option>
                      <option value="Data Science">Data Science / ML</option>
                      <option value="Cloud">Cloud Infrastructure</option>
                    </select>
                  </div>
                )}
              </>
            )}

            <button type="submit" className="btn btn-primary" style={{ width: '100%', marginTop: '1rem' }}>
              {isLoginView ? 'Login' : 'Access Innovation Portal'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  // --- CORE PORTAL DASHBOARD MAIN LAYOUT ---
  const hasApprovedIdea = ideas.some(
    idea => idea.owner_id === currentUser.employee_id &&
      (idea.status === 'Approved' || idea.status === 'In Progress' || idea.status === 'Under Review' || idea.status === 'Completed')
  );

  return (
    <div className="app-container">

      {/* GLOWING welcome modal/onboarding tour overlay */}
      {showOnboarding && (
        <div className="onboarding-overlay">
          <div className="glass-panel onboarding-card">
            <div className="onboarding-progress-dots">
              <span className={`dot ${onboardingStep === 1 ? 'active' : ''}`} />
              <span className={`dot ${onboardingStep === 2 ? 'active' : ''}`} />
              <span className={`dot ${onboardingStep === 3 ? 'active' : ''}`} />
            </div>

            <h2 className="onboarding-title flex-align">
              <Lightbulb className="logo-icon text-success" size={24} style={{ animation: 'bounce 2s infinite' }} />
              <span>Welcome to Innovation Hub, {currentUser.name}!</span>
            </h2>

            {onboardingStep === 1 && (
              <div className="onboarding-step-body">
                <h3>💡 Step 1: Brainstorm & Submit Ideas</h3>
                <p>
                  Got an innovation idea? Share it on the **Submit Idea** portal. The smart TF-IDF Cosine similarity engine automatically screens submissions in real-time to prevent duplicates!
                </p>
                <div className="onboarding-illustration">
                  <div className="illustration-bubble">Preventing duplicate ideas... Done!</div>
                </div>
              </div>
            )}

            {onboardingStep === 2 && (
              <div className="onboarding-step-body">
                <h3>🛡️ Step 2: Auto Domain Routing & Double-Blind Review</h3>
                <p>
                  Your ideas are tagged by Domain (e.g., DevOps, Pega, Data Science) and auto-routed to matched expert Approvers. Our **Double-Blind Desk** strips all personal identifiers to ensure a 100% unbiased review!
                </p>
                <div className="onboarding-illustration">
                  <div className="illustration-bubble reviewer">Reviewing DevOps idea (Anonymous)</div>
                </div>
              </div>
            )}

            {onboardingStep === 3 && (
              <div className="onboarding-step-body">
                <h3>📄 Step 3: Abstract Upload & Implementation</h3>
                <p>
                  Once approved, the **Submit Abstract** tab unlocks! Upload your PDF/DOCX documentation to undergo abstract validation, transitioning your idea to **In Progress** for implementation!
                </p>
                <div className="onboarding-illustration">
                  <div className="illustration-bubble success">Abstract approved! Good luck implementing!</div>
                </div>
              </div>
            )}

            <div className="onboarding-nav-row flex-between">
              {onboardingStep > 1 ? (
                <button className="btn btn-secondary" onClick={() => setOnboardingStep(prev => prev - 1)}>
                  Back
                </button>
              ) : (
                <div />
              )}

              {onboardingStep < 3 ? (
                <button className="btn btn-primary" onClick={() => setOnboardingStep(prev => prev + 1)}>
                  Next Step
                </button>
              ) : (
                <button className="btn btn-primary btn-success flex-align" onClick={handleDismissOnboarding}>
                  <span>Get Started!</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 1. LEFT NAVIGATION SIDEBAR */}
      <aside className="sidebar">
        <div className="logo-container">
          <Lightbulb className="logo-icon" size={24} />
          <span className="logo-text">Innovation Hub</span>
        </div>

        <nav>
          <ul className="nav-links">
            {currentUser?.role === 'admin' && (
              <>
                <li
                  className={`nav-item ${activeTab === 'dashboard' ? 'active' : ''}`}
                  onClick={() => { setActiveTab('dashboard'); setSelectedIdeaId(null); setDuplicateWarning(null); }}
                >
                  <LayoutDashboard className="nav-icon" />
                  <span>Dashboard</span>
                </li>
                <li
                  className={`nav-item ${activeTab === 'user_management' ? 'active' : ''}`}
                  onClick={() => { setActiveTab('user_management'); setSelectedIdeaId(null); setDuplicateWarning(null); }}
                >
                  <Users className="nav-icon" />
                  <span>User Management</span>
                </li>
              </>
            )}

            {currentUser?.role === 'regular' && (
              <>
                <li
                  className={`nav-item ${activeTab === 'my_ideas' ? 'active' : ''}`}
                  onClick={() => { setActiveTab('my_ideas'); setSelectedIdeaId(null); setDuplicateWarning(null); }}
                >
                  <LayoutDashboard className="nav-icon" />
                  <span>My Ideas</span>
                </li>
                <li
                  className={`nav-item ${activeTab === 'submit' ? 'active' : ''}`}
                  onClick={() => { setActiveTab('submit'); setDuplicateWarning(null); }}
                >
                  <PlusCircle className="nav-icon" />
                  <span>Submit Idea</span>
                </li>
                <li
                  className={`nav-item ${activeTab === 'abstract' ? 'active' : ''} ${(!hasApprovedIdea) ? 'disabled-gated' : ''}`}
                  onClick={() => {
                    if (!hasApprovedIdea) {
                      alert("🔐 Gated feature: The 'Submit Abstract' panel unlocks automatically once one of your ideas is reviewed and marked 'Approved'!");
                      return;
                    }
                    setActiveTab('abstract');
                    setDuplicateWarning(null);
                  }}
                  title={(!hasApprovedIdea) ? "Gated: Unlocks when you have an Approved Idea" : "Submit abstract file"}
                  style={(!hasApprovedIdea) ? { opacity: 0.5 } : {}}
                >
                  {(!hasApprovedIdea) ? (
                    <Lock className="nav-icon text-muted" size={18} />
                  ) : (
                    <Unlock className="nav-icon text-success" size={18} />
                  )}
                  <span>Submit Abstract</span>
                </li>
              </>
            )}

            {currentUser?.role === 'reviewer' && (
              <>
                <li
                  className={`nav-item ${activeTab === 'reviewer' ? 'active' : ''}`}
                  onClick={() => { setActiveTab('reviewer'); setSelectedIdeaId(null); setDuplicateWarning(null); }}
                >
                  <ShieldAlert className="nav-icon" />
                  <span>Reviewer Console</span>
                </li>
                <li
                  className={`nav-item ${activeTab === 'reviewer_dashboard' ? 'active' : ''}`}
                  onClick={() => { setActiveTab('reviewer_dashboard'); setSelectedIdeaId(null); setDuplicateWarning(null); }}
                >
                  <LayoutDashboard className="nav-icon" />
                  <span>Reviewer Dashboard</span>
                </li>
              </>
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
              {currentUser.name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2)}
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

        {/* TAB: DASHBOARD VIEW (Admin Only) */}
        {activeTab === 'dashboard' && currentUser?.role === 'admin' && !selectedIdeaId && (
          <div>
            <div className="page-header">
              <h1 className="page-title">Innovation Hub - Admin Dashboard</h1>
              <p className="page-subtitle">Track, search, and collaborate on shared department concepts</p>
            </div>

            {/* A. Dynamic Stat Cards */}
            <div className="stats-grid" style={{ marginBottom: '1.5rem' }}>
              <div
                className={`stat-card glass-panel stat-all ${filterStatus === '' ? 'active-filter' : ''}`}
                onClick={() => setFilterStatus('')}
                style={{ cursor: 'pointer', transition: 'all 0.2s ease' }}
              >
                <span className="stat-label">Total Ideas</span>
                <span className="stat-val">{stats.total || 0}</span>
              </div>
              <div
                className={`stat-card glass-panel stat-new ${filterStatus === 'New / Submitted' ? 'active-filter' : ''}`}
                onClick={() => setFilterStatus('New / Submitted')}
                style={{ cursor: 'pointer', transition: 'all 0.2s ease' }}
              >
                <span className="stat-label">New / Submitted</span>
                <span className="stat-val">{stats.new || 0}</span>
              </div>
              <div
                className={`stat-card glass-panel stat-review ${filterStatus === 'Under Review' ? 'active-filter' : ''}`}
                onClick={() => setFilterStatus('Under Review')}
                style={{ cursor: 'pointer', transition: 'all 0.2s ease' }}
              >
                <span className="stat-label">Under Review</span>
                <span className="stat-val">{stats.review || 0}</span>
              </div>
              <div
                className={`stat-card glass-panel stat-progress ${filterStatus === 'In Progress' ? 'active-filter' : ''}`}
                onClick={() => setFilterStatus('In Progress')}
                style={{ cursor: 'pointer', transition: 'all 0.2s ease' }}
              >
                <span className="stat-label">In Progress</span>
                <span className="stat-val">{stats.progress || 0}</span>
              </div>
              <div
                className={`stat-card glass-panel stat-approved ${filterStatus === 'Approved' ? 'active-filter' : ''}`}
                onClick={() => setFilterStatus('Approved')}
                style={{ cursor: 'pointer', transition: 'all 0.2s ease' }}
              >
                <span className="stat-label">Approved</span>
                <span className="stat-val">{stats.approved || 0}</span>
              </div>
              <div
                className={`stat-card glass-panel stat-completed ${filterStatus === 'Completed' ? 'active-filter' : ''}`}
                onClick={() => setFilterStatus('Completed')}
                style={{ cursor: 'pointer', transition: 'all 0.2s ease' }}
              >
                <span className="stat-label">Completed</span>
                <span className="stat-val">{stats.completed || 0}</span>
              </div>
              <div
                className={`stat-card glass-panel stat-hold ${filterStatus === 'On Hold' ? 'active-filter' : ''}`}
                onClick={() => setFilterStatus('On Hold')}
                style={{ cursor: 'pointer', transition: 'all 0.2s ease' }}
              >
                <span className="stat-label">On Hold</span>
                <span className="stat-val">{stats.on_hold || 0}</span>
              </div>
              <div
                className={`stat-card glass-panel stat-duplicate ${filterStatus === 'Duplicate' ? 'active-filter' : ''}`}
                onClick={() => setFilterStatus('Duplicate')}
                style={{ cursor: 'pointer', transition: 'all 0.2s ease' }}
              >
                <span className="stat-label">Duplicate</span>
                <span className="stat-val">{stats.duplicate || 0}</span>
              </div>
              <div
                className={`stat-card glass-panel stat-incorrect ${filterStatus === 'Incorrect Categorization' ? 'active-filter' : ''}`}
                onClick={() => setFilterStatus('Incorrect Categorization')}
                style={{ cursor: 'pointer', transition: 'all 0.2s ease' }}
              >
                <span className="stat-label">Incorrect Cat</span>
                <span className="stat-val">{stats.incorrect_categorization || 0}</span>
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
                  <option value="Duplicate">Duplicate</option>
                  <option value="Incorrect Categorization">Incorrect Categorization</option>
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
                        <th>Domain Focus</th>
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
                        if (idea.status === 'Duplicate') badgeClass = 'duplicate';
                        if (idea.status === 'Incorrect Categorization') badgeClass = 'incorrect';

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
                              <span className="tag-chip">{idea.domain_tag}</span>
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

        {/* TAB: MY IDEAS VIEW (Regular Employees Only) */}
        {activeTab === 'my_ideas' && currentUser?.role === 'regular' && !selectedIdeaId && (
          <div>
            <div className="page-header">
              <h1 className="page-title">My Submitted Ideas</h1>
              <p className="page-subtitle">Track and manage your innovation submissions</p>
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
                  <option value="Duplicate">Duplicate</option>
                  <option value="Incorrect Categorization">Incorrect Categorization</option>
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

        {/* TAB: REVIEWER DASHBOARD VIEW */}
        {activeTab === 'reviewer_dashboard' && currentUser?.role === 'reviewer' && (
          <div>
            <div className="page-header">
              <h1 className="page-title">Reviewer Analytics Dashboard</h1>
              <p className="page-subtitle">Overview of your assigned ideas, abstracts, and evaluation progress</p>
            </div>

            <div className="stats-grid">
              <div className="stat-card glass-panel stat-all">
                <span className="stat-label">Total Assigned Ideas</span>
                <span className="stat-val">{reviewerStats.total_ideas}</span>
              </div>
              <div className="stat-card glass-panel stat-progress">
                <span className="stat-label">Ideas Reviewed</span>
                <span className="stat-val">{reviewerStats.reviewed_ideas}</span>
              </div>
              <div className="stat-card glass-panel stat-review">
                <span className="stat-label">Ideas Pending Review</span>
                <span className="stat-val">{reviewerStats.pending_ideas}</span>
              </div>
              <div className="stat-card glass-panel stat-approved">
                <span className="stat-label">Total Assigned Abstracts</span>
                <span className="stat-val">{reviewerStats.total_abstracts}</span>
              </div>
              <div className="stat-card glass-panel stat-completed">
                <span className="stat-label">Abstracts Reviewed</span>
                <span className="stat-val">{reviewerStats.reviewed_abstracts}</span>
              </div>
              <div className="stat-card glass-panel stat-hold">
                <span className="stat-label">Abstracts Pending Review</span>
                <span className="stat-val">{reviewerStats.pending_abstracts}</span>
              </div>
            </div>
          </div>
        )}

        {/* TAB: ADMIN USER MANAGEMENT VIEW */}
        {activeTab === 'user_management' && currentUser?.role === 'admin' && (
          <div>
            <div className="page-header">
              <h1 className="page-title">User Permission Directory</h1>
              <p className="page-subtitle">Configure employee roles, permissions, and domain competency specialties.</p>
            </div>

            <div className="glass-panel">
              <div className="table-container">
                {usersList.length === 0 ? (
                  <div style={{ padding: '3rem', textAlign: 'center' }}>
                    <p className="text-muted">No registered users in the database.</p>
                  </div>
                ) : (
                  <table>
                    <thead>
                      <tr>
                        <th>Employee ID</th>
                        <th>Name</th>
                        <th>Email</th>
                        <th>Role</th>
                        <th>Domain Competency</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {usersList.map((user) => {
                        return (
                          <tr key={user.employee_id}>
                            <td>
                              <span style={{ fontWeight: 700 }}>{user.employee_id}</span>
                            </td>
                            <td>{user.name}</td>
                            <td>{user.email}</td>
                            <td>
                              <select
                                className="filter-select"
                                style={{ margin: 0, padding: '0.25rem 0.5rem', fontSize: '0.85rem' }}
                                value={user.role}
                                onChange={(e) => updateUserRoleAndDomain(user.employee_id, e.target.value, user.domain)}
                              >
                                <option value="regular">regular</option>
                                <option value="reviewer">reviewer</option>
                                <option value="admin">admin</option>
                              </select>
                            </td>
                            <td>
                              {user.role === 'reviewer' ? (
                                <select
                                  className="filter-select"
                                  style={{ margin: 0, padding: '0.25rem 0.5rem', fontSize: '0.85rem' }}
                                  value={user.domain || 'DevOps'}
                                  onChange={(e) => updateUserRoleAndDomain(user.employee_id, user.role, e.target.value)}
                                >
                                  <option value="DevOps">DevOps</option>
                                  <option value="Pega">Pega Automation</option>
                                  <option value="Data Science">Data Science / ML</option>
                                  <option value="Cloud">Cloud Infrastructure</option>
                                </select>
                              ) : (
                                <span className="text-muted" style={{ fontStyle: 'italic', fontSize: '0.85rem' }}>N/A</span>
                              )}
                            </td>
                            <td>
                              <button
                                onClick={() => {
                                  const targetRole = user.role === 'reviewer' ? 'regular' : 'reviewer';
                                  updateUserRoleAndDomain(user.employee_id, targetRole, user.domain);
                                }}
                                className="btn btn-secondary"
                                style={{ fontSize: '0.75rem', padding: '0.25rem 0.5rem' }}
                              >
                                {user.role === 'reviewer' ? 'Demote to regular' : 'Promote to reviewer'}
                              </button>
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
              <div className="duplicate-warning-box" style={{ background: 'rgba(239, 68, 68, 0.05)', border: '1px solid rgba(239, 68, 68, 0.2)', borderRadius: '12px', padding: '1.5rem', marginBottom: '2rem' }}>
                <div className="warning-header" style={{ display: 'flex', gap: '1rem', alignItems: 'center', marginBottom: '1.5rem', color: '#f87171' }}>
                  <AlertTriangle size={28} className="animate-pulse" />
                  <div>
                    <h3 style={{ fontSize: '1.25rem', fontWeight: 'bold' }}>Possible Duplicate Detected!</h3>
                    <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                      The TF-IDF similarity scanner found active submissions exceeding the 75% concept matching threshold.
                    </p>
                  </div>
                </div>

                <div className="mb-4" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                  {duplicateWarning.similar_ideas.map((match) => (
                    <div key={match.id} className="duplicate-card-item" style={{ background: 'rgba(3, 7, 18, 0.6)', border: '1px solid var(--glass-border)', padding: '1rem', borderRadius: '8px' }}>
                      <div className="flex-between font-bold" style={{ marginBottom: '0.25rem' }}>
                        <span style={{ fontSize: '1rem', color: 'var(--text-primary)' }}>{match.title}</span>
                        <span className="text-danger" style={{ fontSize: '0.85rem', fontWeight: 600 }}>Match Confidence: {int(match.score * 100)}%</span>
                      </div>
                      <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '0.5rem' }}>
                        Category: <span style={{ fontWeight: 600 }}>{match.category}</span> | Status: <span style={{ fontWeight: 600, color: '#f87171' }}>{match.status}</span>
                      </p>
                      <p style={{ fontSize: '0.85rem', fontStyle: 'italic', color: 'var(--text-muted)' }}>"{match.abstract}"</p>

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

                <div className="form-group mb-4" style={{ textAlign: 'left' }}>
                  <label style={{ fontWeight: 'bold', color: 'var(--text-primary)', display: 'block', marginBottom: '0.5rem' }}>
                    Why is your idea unique/different? (Mandatory justification to proceed)
                  </label>
                  <textarea
                    rows={3}
                    placeholder="E.g., This project targets DevOps integrations specifically, leveraging local custom stems instead of standard heavy cloud wrappers..."
                    value={formJustification}
                    onChange={(e) => setFormJustification(e.target.value)}
                    required
                  />
                </div>

                <div className="button-row">
                  <button
                    onClick={() => handleIdeaSubmit(null, true)}
                    className="btn btn-danger flex-align"
                    disabled={!formJustification.trim()}
                    style={!formJustification.trim() ? { opacity: 0.5, cursor: 'not-allowed' } : {}}
                  >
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
                    <option value="AI">AI Innovation</option>
                    <option value="General">General Business</option>
                  </select>
                </div>

                <div className="form-group">
                  <label>Contribution Structure</label>
                  <select value={formContribution} onChange={(e) => setFormContribution(e.target.value)}>
                    <option value="Individual">Individual Contribution</option>
                    <option value="Team">Team Collaboration</option>
                  </select>
                </div>

                {formContribution === 'Team' && (
                  <div className="form-group" style={{ animation: 'fadeIn 0.3s ease-out' }}>
                    <label>Team Name</label>
                    <input
                      type="text"
                      placeholder="E.g., Squad Orion Cloud Integration"
                      value={formTeamName}
                      onChange={(e) => setFormTeamName(e.target.value)}
                      required
                    />
                  </div>
                )}

                <div className="form-group">
                  <label>Target Reviewer Domain Focus (Auto-Routing Tag)</label>
                  <select value={formDomainTag} onChange={(e) => setFormDomainTag(e.target.value)}>
                    <option value="DevOps">DevOps Systems</option>
                    <option value="Pega">Pega Automation</option>
                    <option value="Data Science">Data Science / ML</option>
                    <option value="Cloud">Cloud Infrastructure</option>
                  </select>
                </div>

                <div className="button-row">
                  <button type="submit" className="btn btn-primary flex-align">
                    <PlusCircle size={16} />
                    <span>Verify & Submit Idea</span>
                  </button>

                  <button type="button" onClick={() => { setActiveTab(currentUser?.role === 'admin' ? 'dashboard' : (currentUser?.role === 'reviewer' ? 'reviewer' : 'my_ideas')); }} className="btn btn-secondary">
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

            {/* A. Dynamic Stat Cards */}
            <div className="stats-grid" style={{ marginBottom: '1.5rem' }}>
              <div
                className={`stat-card glass-panel stat-all ${filterStatus === '' ? 'active-filter' : ''}`}
                onClick={() => setFilterStatus('')}
                style={{ cursor: 'pointer', transition: 'all 0.2s ease' }}
              >
                <span className="stat-label">Total Assigned Ideas</span>
                <span className="stat-val">{stats.total || 0}</span>
              </div>
              <div
                className={`stat-card glass-panel stat-new ${filterStatus === 'New / Submitted' ? 'active-filter' : ''}`}
                onClick={() => setFilterStatus('New / Submitted')}
                style={{ cursor: 'pointer', transition: 'all 0.2s ease' }}
              >
                <span className="stat-label">New / Submitted</span>
                <span className="stat-val">{stats.new || 0}</span>
              </div>
              <div
                className={`stat-card glass-panel stat-review ${filterStatus === 'Under Review' ? 'active-filter' : ''}`}
                onClick={() => setFilterStatus('Under Review')}
                style={{ cursor: 'pointer', transition: 'all 0.2s ease' }}
              >
                <span className="stat-label">Under Review</span>
                <span className="stat-val">{stats.review || 0}</span>
              </div>
              <div
                className={`stat-card glass-panel stat-progress ${filterStatus === 'In Progress' ? 'active-filter' : ''}`}
                onClick={() => setFilterStatus('In Progress')}
                style={{ cursor: 'pointer', transition: 'all 0.2s ease' }}
              >
                <span className="stat-label">In Progress</span>
                <span className="stat-val">{stats.progress || 0}</span>
              </div>
              <div
                className={`stat-card glass-panel stat-approved ${filterStatus === 'Approved' ? 'active-filter' : ''}`}
                onClick={() => setFilterStatus('Approved')}
                style={{ cursor: 'pointer', transition: 'all 0.2s ease' }}
              >
                <span className="stat-label">Approved</span>
                <span className="stat-val">{stats.approved || 0}</span>
              </div>
              <div
                className={`stat-card glass-panel stat-completed ${filterStatus === 'Completed' ? 'active-filter' : ''}`}
                onClick={() => setFilterStatus('Completed')}
                style={{ cursor: 'pointer', transition: 'all 0.2s ease' }}
              >
                <span className="stat-label">Completed</span>
                <span className="stat-val">{stats.completed || 0}</span>
              </div>
              <div
                className={`stat-card glass-panel stat-hold ${filterStatus === 'On Hold' ? 'active-filter' : ''}`}
                onClick={() => setFilterStatus('On Hold')}
                style={{ cursor: 'pointer', transition: 'all 0.2s ease' }}
              >
                <span className="stat-label">On Hold</span>
                <span className="stat-val">{stats.on_hold || 0}</span>
              </div>
              <div
                className={`stat-card glass-panel stat-duplicate ${filterStatus === 'Duplicate' ? 'active-filter' : ''}`}
                onClick={() => setFilterStatus('Duplicate')}
                style={{ cursor: 'pointer', transition: 'all 0.2s ease' }}
              >
                <span className="stat-label">Duplicate</span>
                <span className="stat-val">{stats.duplicate || 0}</span>
              </div>
              <div
                className={`stat-card glass-panel stat-incorrect ${filterStatus === 'Incorrect Categorization' ? 'active-filter' : ''}`}
                onClick={() => setFilterStatus('Incorrect Categorization')}
                style={{ cursor: 'pointer', transition: 'all 0.2s ease' }}
              >
                <span className="stat-label">Incorrect Focus</span>
                <span className="stat-val">{stats.incorrect_categorization || 0}</span>
              </div>
            </div>

            {/* B. Filters Console */}
            <div className="glass-panel" style={{ padding: '1.25rem 1.5rem', marginBottom: '1.5rem' }}>
              <div className="filter-panel">
                <div className="filter-input flex-align" style={{ background: 'rgba(3, 7, 18, 0.4)', borderRadius: '0.75rem', paddingLeft: '1rem', border: '1px solid var(--glass-border)', flex: 1 }}>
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
                  <option value="Duplicate">Duplicate</option>
                  <option value="Incorrect Categorization">Incorrect Categorization</option>
                </select>
              </div>
            </div>

            <div className="glass-panel">
              <div className="table-container">
                {ideas.length === 0 ? (
                  <div style={{ padding: '3rem', textAlign: 'center' }}>
                    <p className="text-muted">No ideas assigned to you match the current filters.</p>
                  </div>
                ) : (
                  <table>
                    <thead>
                      <tr>
                        <th>Title / Abstract</th>
                        <th>Owner</th>
                        <th>Current Status</th>
                        <th>Domain Focus</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ideas.map((idea) => (
                        <tr key={idea.id}>
                          <td>
                            <div style={{ fontWeight: 700 }}>{idea.title}</div>
                            <div style={{ color: 'var(--text-secondary)', fontSize: '0.8rem' }}>{idea.abstract}</div>
                          </td>
                          <td>
                            <span className="text-muted" style={{ fontStyle: 'italic', fontSize: '0.85rem' }}>Anonymous Creator</span>
                          </td>
                          <td>
                            <span className={`status-badge ${idea.status === 'New / Submitted' ? 'new' :
                                idea.status === 'Under Review' ? 'review' :
                                  idea.status === 'Approved' ? 'approved' :
                                    idea.status === 'Rejected' ? 'rejected' :
                                      idea.status === 'In Progress' ? 'progress' :
                                        idea.status === 'Completed' ? 'completed' :
                                          idea.status === 'On Hold' ? 'hold' :
                                            idea.status === 'Duplicate' ? 'duplicate' :
                                              idea.status === 'Incorrect Categorization' ? 'incorrect' : 'hold'
                              }`}>
                              {idea.status}
                            </span>
                          </td>
                          <td><span className="tag-chip">{idea.domain_tag}</span></td>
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

        {/* TAB: SUBMIT ABSTRACT TAB */}
        {activeTab === 'abstract' && (
          <div style={{ maxWidth: '800px', margin: '0 auto' }}>
            <div className="page-header">
              <h1 className="page-title">Submit Abstract Document</h1>
              <p className="page-subtitle">Upload abstract files (PDF/DOCX/TXT) for your Approved ideas to unlock implementation phase.</p>
            </div>

            {abstractFeedbackMessage && (
              <div className="notification-alert-card stalled" style={{ background: 'rgba(16, 185, 129, 0.1)', border: '1px solid rgba(16, 185, 129, 0.3)', color: '#34d399', marginBottom: '1.5rem', padding: '1rem', borderRadius: '12px' }}>
                <p style={{ fontWeight: 'bold' }}>🎉 Success!</p>
                <p>{abstractFeedbackMessage}</p>
              </div>
            )}

            <form onSubmit={handleAbstractSubmit} className="glass-panel">
              <div className="form-group">
                <label>Select Approved Idea</label>
                <select
                  value={abstractIdeaId}
                  onChange={(e) => setAbstractIdeaId(e.target.value)}
                  required
                >
                  <option value="">-- Choose an Approved Idea --</option>
                  {ideas
                    .filter(idea => idea.owner_id === currentUser.employee_id && idea.status === 'Approved')
                    .map(idea => (
                      <option key={idea.id} value={idea.id}>
                        {idea.title} (ID: {idea.id})
                      </option>
                    ))
                  }
                </select>
                {ideas.filter(idea => idea.owner_id === currentUser.employee_id && idea.status === 'Approved').length === 0 && (
                  <p className="text-muted" style={{ fontSize: '0.8rem', marginTop: '0.5rem', color: '#f87171' }}>
                    ⚠️ You do not have any Ideas in "Approved" state right now.
                  </p>
                )}
              </div>

              <div className="form-group">
                <label>Mock Document Upload (Select File)</label>
                <select
                  value={abstractFileName}
                  onChange={(e) => setAbstractFileName(e.target.value)}
                  required
                >
                  <option value="">-- Choose File Type Simulation --</option>
                  <option value="detailed_abstract_architecture.pdf">detailed_abstract_architecture.pdf</option>
                  <option value="innovation_technical_whitepaper.docx">innovation_technical_whitepaper.docx</option>
                  <option value="implementation_roadmap.txt">implementation_roadmap.txt</option>
                </select>
              </div>

              <div className="button-row">
                <button
                  type="submit"
                  className="btn btn-primary flex-align"
                  disabled={!abstractIdeaId || !abstractFileName}
                  style={(!abstractIdeaId || !abstractFileName) ? { opacity: 0.5, cursor: 'not-allowed' } : {}}
                >
                  <PlusCircle size={16} />
                  <span>Submit Abstract File</span>
                </button>

                <button type="button" onClick={() => { setActiveTab(currentUser?.role === 'admin' ? 'dashboard' : (currentUser?.role === 'reviewer' ? 'reviewer' : 'my_ideas')); }} className="btn btn-secondary">
                  <span>Cancel</span>
                </button>
              </div>
            </form>
          </div>
        )}

        {/* TAB: IDEA DETAIL PAGE */}
        {activeTab === 'detail' && ideaDetail && (
          <div style={{ maxWidth: '900px', margin: '0 auto' }}>

            <button
              onClick={() => { setActiveTab(currentUser?.role === 'admin' ? 'dashboard' : (currentUser?.role === 'reviewer' ? 'reviewer' : 'my_ideas')); setSelectedIdeaId(null); }}
              className="btn btn-secondary flex-align mb-4"
              style={{ fontSize: '0.85rem', padding: '0.5rem 1rem' }}
            >
              <ArrowLeft size={14} />
              <span>Back to Board</span>
            </button>

            {/* A. Main Details Panel */}
            <div className="glass-panel">
              <div className="flex-between mb-4">
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  <span className="tag-chip" style={{ fontSize: '0.85rem', padding: '0.25rem 0.75rem', background: 'rgba(139, 92, 246, 0.15)', borderColor: 'rgba(139, 92, 246, 0.35)', color: 'var(--primary)' }}>Focus: {ideaDetail.domain_tag}</span>
                  <span className="tag-chip" style={{ fontSize: '0.85rem', padding: '0.25rem 0.75rem' }}>Category: {ideaDetail.category}</span>
                </div>

                {/* Dynamically Styled Badge */}
                <span className={`status-badge ${ideaDetail.status === 'New / Submitted' ? 'new' :
                    ideaDetail.status === 'Under Review' ? 'review' :
                      ideaDetail.status === 'Approved' ? 'approved' :
                        ideaDetail.status === 'Rejected' ? 'rejected' :
                          ideaDetail.status === 'In Progress' ? 'progress' :
                            ideaDetail.status === 'Completed' ? 'completed' :
                              ideaDetail.status === 'On Hold' ? 'hold' :
                                ideaDetail.status === 'Duplicate' ? 'duplicate' :
                                  ideaDetail.status === 'Incorrect Categorization' ? 'incorrect' : 'hold'
                  }`} style={{ fontSize: '0.9rem', padding: '0.35rem 1rem' }}>
                  {ideaDetail.status}
                </span>
              </div>

              <h1 style={{ fontSize: '1.75rem', fontWeight: 800, marginBottom: '0.75rem', letterSpacing: '-0.02em' }}>
                {ideaDetail.title}
              </h1>

              <div style={{ display: 'flex', gap: '2rem', flexWrap: 'wrap', marginBottom: '2rem', fontSize: '0.85rem', color: 'var(--text-muted)', borderBottom: '1px solid var(--glass-border)', paddingBottom: '1rem' }}>
                {currentUser?.role !== 'reviewer' ? (
                  <>
                    <div>Owner: <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{ideaDetail.owner_id}</span></div>
                    <div>Contribution Structure: <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{ideaDetail.contribution_type === 'Team' ? `Team (${ideaDetail.team_name})` : 'Individual'}</span></div>
                  </>
                ) : (
                  <div>Creator: <span style={{ fontWeight: 600, color: 'var(--text-primary)', fontStyle: 'italic' }}>Anonymous Creator</span></div>
                )}
                {ideaDetail.reviewer_id && (
                  <div>Assigned Reviewer: <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{ideaDetail.reviewer_id}</span></div>
                )}
                <div>Domain Filter: <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{ideaDetail.domain_tag || 'General'}</span></div>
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
              {currentUser.role !== 'reviewer' && ideaDetail.owner_id !== currentUser.employee_id && (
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

            {/* C. Abstract Document Status & Review Desk */}
            {ideaDetail.abstract_relation && (
              <div className="glass-panel" style={{ marginTop: '2rem', border: '1px solid var(--glass-border-focus)' }}>
                <h3 className="flex-align font-bold mb-4" style={{ color: 'var(--text-primary)' }}>
                  <Users size={18} className="text-success" />
                  <span>Abstract Evaluation Desk</span>
                </h3>

                <div style={{ background: 'rgba(3, 7, 18, 0.4)', padding: '1rem', borderRadius: '8px', border: '1px solid var(--glass-border)', marginBottom: '1rem' }}>
                  <p style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                    📄 Document: <span style={{ fontStyle: 'italic' }}>{ideaDetail.abstract_relation.file_name}</span>
                  </p>
                  <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginTop: '0.25rem' }}>
                    Submitted at: {new Date(ideaDetail.abstract_relation.submitted_at).toLocaleString()}
                  </p>
                  <p style={{ marginTop: '0.5rem', fontSize: '0.9rem' }}>
                    Verification Audit Status:
                    <span className={`status-badge ${ideaDetail.abstract_relation.status === 'Pending' ? 'review' :
                        ideaDetail.abstract_relation.status === 'Approved' ? 'approved' : 'rejected'
                      }`} style={{ marginLeft: '0.5rem' }}>
                      {ideaDetail.abstract_relation.status}
                    </span>
                  </p>
                  {ideaDetail.abstract_relation.feedback && (
                    <p style={{ color: '#f87171', fontSize: '0.85rem', fontStyle: 'italic', marginTop: '0.5rem' }}>
                      Reviewer Feedback: "{ideaDetail.abstract_relation.feedback}"
                    </p>
                  )}
                </div>

                {/* Reviewer actions for Pending Abstract */}
                {(currentUser.role === 'reviewer' || currentUser.role === 'admin') && ideaDetail.abstract_relation.status === 'Pending' && (
                  <div style={{ marginTop: '1rem', borderTop: '1px solid var(--glass-border)', paddingTop: '1rem' }}>
                    <h4 style={{ fontSize: '0.95rem', fontWeight: 600, marginBottom: '0.5rem' }}>Audit Submitted Abstract</h4>
                    <div className="form-group">
                      <textarea
                        rows={2}
                        placeholder="Provide abstract feedback or rejection reason..."
                        value={abstractReviewFeedback}
                        onChange={(e) => setAbstractReviewFeedback(e.target.value)}
                      />
                    </div>
                    <div className="button-row">
                      <button onClick={() => handleAbstractReview('Approved')} className="btn btn-primary flex-align" style={{ padding: '0.4rem 1rem', fontSize: '0.85rem' }}>
                        <CheckCircle size={14} />
                        <span>Approve Abstract</span>
                      </button>
                      <button onClick={() => handleAbstractReview('Rejected')} className="btn btn-danger flex-align" style={{ padding: '0.4rem 1rem', fontSize: '0.85rem' }}>
                        <XCircle size={14} />
                        <span>Reject Abstract</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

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

                <div className="button-row" style={{ flexWrap: 'wrap', gap: '0.75rem' }}>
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

                  <button onClick={() => handleStatusTransition('Duplicate')} className="btn btn-secondary flex-align">
                    <Copy size={14} style={{ color: '#f87171' }} />
                    <span>Mark Duplicate</span>
                  </button>

                  <button onClick={() => handleStatusTransition('Rejected')} className="btn btn-danger flex-align">
                    <XCircle size={14} />
                    <span>Reject</span>
                  </button>
                </div>

                <div style={{ marginTop: '1.5rem', borderTop: '1px solid var(--glass-border)', paddingTop: '1.25rem' }}>
                  <h4 style={{ fontSize: '0.95rem', fontWeight: 600, marginBottom: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#f472b6' }}>
                    <AlertTriangle size={15} />
                    <span>Incorrect Domain Re-routing Gating</span>
                  </h4>
                  <div className="filter-panel" style={{ gap: '1rem', alignItems: 'flex-end', marginBottom: 0 }}>
                    <div className="form-group" style={{ flex: 1, marginBottom: 0 }}>
                      <label>Select Correct Target Reviewer Domain Focus</label>
                      <select
                        className="filter-select"
                        value={selectedCorrectDomain}
                        onChange={(e) => setSelectedCorrectDomain(e.target.value)}
                        style={{ width: '100%', marginTop: '0.25rem' }}
                      >
                        <option value="">-- Choose Correct Domain Focus --</option>
                        <option value="DevOps">DevOps Systems</option>
                        <option value="Pega">Pega Automation</option>
                        <option value="Data Science">Data Science / ML</option>
                        <option value="Cloud">Cloud Infrastructure</option>
                      </select>
                    </div>
                    <button
                      onClick={() => {
                        if (!selectedCorrectDomain) {
                          alert("Please select the correct domain focus to re-route!");
                          return;
                        }
                        handleStatusTransition('Incorrect Categorization', selectedCorrectDomain);
                      }}
                      className="btn btn-primary"
                      style={{ height: '42px', padding: '0 1.5rem', background: 'linear-gradient(135deg, #ec4899, #8b5cf6)', border: 'none' }}
                    >
                      Re-Route & Submit
                    </button>
                  </div>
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
                          {currentUser.role !== 'reviewer' ? `Updated by: \u0060${log.changed_by}\u0060 | ` : ""}{new Date(log.created_at).toLocaleString()}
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
                          <span style={{ fontWeight: 700 }}>
                            Author: {currentUser.role === 'reviewer' ? comment.author_role_display : `\u0060${comment.author_id}\u0060`}
                          </span>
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
