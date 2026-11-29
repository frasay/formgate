import React, { useCallback, useEffect, useState } from "react";
import { supabase } from "./supabaseClient.js";
import { FormGateLogo, Icon } from "./components/BrandAndIcons.jsx";
import LoginForm from "./components/LoginForm.jsx";
import ProfileModal, { getInitials } from "./components/ProfileModal.jsx";
import SubmissionsInbox from "./components/SubmissionsInbox.jsx";
import SitesManager from "./components/SitesManager.jsx";
import UserGuide from "./components/UserGuide.jsx";
import ToastStack from "./components/ToastStack.jsx";

function getInitialTheme() {
  const attr = document.documentElement.getAttribute("data-theme");
  if (attr === "dark" || attr === "light") return attr;
  return "light";
}

export default function App() {
  const [session, setSession] = useState(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [activeTab, setActiveTab] = useState("submissions");
  const [theme, setTheme] = useState(getInitialTheme);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [openCreateSiteSignal, setOpenCreateSiteSignal] = useState(0);
  const [toasts, setToasts] = useState([]);

  // Sync theme attribute and persist in localStorage
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    try {
      localStorage.setItem("formgate_theme", theme);
    } catch {
      // Ignore storage errors in private browsing
    }
  }, [theme]);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session || null);
      setCheckingAuth(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession || null);
    });

    return () => subscription.unsubscribe();
  }, []);

  const notify = useCallback((message, type = "success") => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3200);
  }, []);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  function toggleTheme() {
    setTheme((prev) => (prev === "dark" ? "light" : "dark"));
  }

  function selectTab(tab) {
    setActiveTab(tab);
    setMobileNavOpen(false);
  }

  function jumpToCreateWebsite() {
    setActiveTab("websites");
    setMobileNavOpen(false);
    setOpenCreateSiteSignal((n) => n + 1);
  }

  async function handleSignOut() {
    await supabase.auth.signOut();
  }

  if (checkingAuth) {
    return (
      <div className="loading-screen">
        <FormGateLogo size="lg" />
        <p className="muted">Opening studio...</p>
      </div>
    );
  }

  if (!session) {
    return <LoginForm theme={theme} onToggleTheme={toggleTheme} />;
  }

  const user = session.user;
  const meta = user?.user_metadata || {};
  const displayName =
    meta.display_name ||
    meta.full_name ||
    (user?.email ? user.email.split("@")[0] : "Admin");
  const avatarUrl = meta.avatar_url || "";
  const initials = getInitials(displayName, user?.email);

  return (
    <div className="studio-shell">
      {/* Mobile Header */}
      <header className="mobile-header">
        <FormGateLogo size="sm" showTag />
        <button
          type="button"
          className="btn-icon-only"
          aria-label="Toggle navigation menu"
          onClick={() => setMobileNavOpen((prev) => !prev)}
        >
          <Icon name={mobileNavOpen ? "x" : "menu"} size={20} />
        </button>
      </header>

      {/* Mobile Drawer Backdrop */}
      {mobileNavOpen && (
        <div
          className="sidebar-backdrop"
          onClick={() => setMobileNavOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Persistent Refined Studio Sidebar */}
      <aside className={`sidebar ${mobileNavOpen ? "open" : ""}`}>
        <div className="sidebar-top">
          <FormGateLogo size="md" showTag />
        </div>

        <nav className="sidebar-nav" aria-label="Primary navigation">
          <span className="nav-section-label">Workspace</span>

          <button
            type="button"
            className={`sidebar-link ${activeTab === "submissions" ? "active" : ""}`}
            onClick={() => selectTab("submissions")}
          >
            <Icon name="inbox" size={17} />
            <span>Submissions</span>
            {unreadCount > 0 && (
              <span className="nav-counter">{unreadCount}</span>
            )}
          </button>

          <button
            type="button"
            className={`sidebar-link ${activeTab === "websites" ? "active" : ""}`}
            onClick={() => selectTab("websites")}
          >
            <Icon name="globe" size={17} />
            <span>Websites</span>
          </button>

          <span className="nav-section-label nav-section-spaced">Resources</span>

          <button
            type="button"
            className={`sidebar-link ${activeTab === "guide" ? "active" : ""}`}
            onClick={() => selectTab("guide")}
          >
            <Icon name="book" size={17} />
            <span>User Guide</span>
          </button>
        </nav>

        {/* Bottom Dock: User Profile ABOVE Theme Toggle */}
        <div className="sidebar-footer">
          <button
            type="button"
            className="profile-dock"
            onClick={() => setShowProfileModal(true)}
            title="Click to update your profile photo or name"
          >
            <div className="avatar-circle">
              {avatarUrl ? (
                <img src={avatarUrl} alt={displayName} />
              ) : (
                <span>{initials}</span>
              )}
              <span className="avatar-edit-dot" aria-hidden="true">
                <Icon name="camera" size={10} />
              </span>
            </div>
            <div className="profile-dock-meta">
              <span className="profile-dock-name">{displayName}</span>
              <span className="profile-dock-email">{user?.email}</span>
            </div>
          </button>

          {/* Segmented Light / Dark Mode Switch */}
          <div className="theme-switch" role="group" aria-label="Color theme">
            <button
              type="button"
              className={`theme-option ${theme === "light" ? "active" : ""}`}
              onClick={() => setTheme("light")}
            >
              <Icon name="sun" size={14} />
              <span>Light</span>
            </button>
            <button
              type="button"
              className={`theme-option ${theme === "dark" ? "active" : ""}`}
              onClick={() => setTheme("dark")}
            >
              <Icon name="moon" size={14} />
              <span>Dark</span>
            </button>
          </div>

          <button
            type="button"
            className="signout-link"
            onClick={handleSignOut}
          >
            <Icon name="logout" size={15} />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Stage */}
      <main className="studio-main">
        <div className="studio-container">
          {activeTab === "submissions" && (
            <SubmissionsInbox
              onUnreadCountChange={setUnreadCount}
              onNotify={notify}
            />
          )}
          {activeTab === "websites" && (
            <SitesManager
              userId={user.id}
              openCreateSignal={openCreateSiteSignal}
              onNotify={notify}
            />
          )}
          {activeTab === "guide" && (
            <UserGuide
              onCreateWebsite={jumpToCreateWebsite}
              onNotify={notify}
            />
          )}
        </div>
      </main>

      {showProfileModal && (
        <ProfileModal
          user={user}
          onClose={() => setShowProfileModal(false)}
          onSaved={(updatedUser) =>
            setSession((prev) => (prev ? { ...prev, user: updatedUser } : prev))
          }
          onNotify={notify}
        />
      )}

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
