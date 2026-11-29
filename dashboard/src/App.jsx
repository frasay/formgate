import React, { useEffect, useState } from "react";
import { supabase } from "./supabaseClient.js";
import LoginForm from "./components/LoginForm.jsx";
import SubmissionsInbox from "./components/SubmissionsInbox.jsx";
import SitesManager from "./components/SitesManager.jsx";

export default function App() {
  const [session, setSession] = useState(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [activeTab, setActiveTab] = useState("submissions");

  useEffect(() => {
    // 1. Check if the admin is already signed in when the page loads
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session || null);
      setCheckingAuth(false);
    });

    // 2. Listen for login / logout events automatically
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession || null);
    });

    return () => subscription.unsubscribe();
  }, []);

  async function handleSignOut() {
    await supabase.auth.signOut();
  }

  if (checkingAuth) {
    return (
      <div className="loading-screen">
        <p className="muted">Checking session...</p>
      </div>
    );
  }

  if (!session) {
    return <LoginForm />;
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-left">
          <div className="brand">
            <span className="brand-dot" />
            <span>FormGate</span>
            <span className="brand-tag">Admin</span>
          </div>
          <nav className="topnav" aria-label="Dashboard sections">
            <button
              type="button"
              className={`nav-item ${activeTab === "submissions" ? "active" : ""}`}
              onClick={() => setActiveTab("submissions")}
            >
              Submissions
            </button>
            <button
              type="button"
              className={`nav-item ${activeTab === "websites" ? "active" : ""}`}
              onClick={() => setActiveTab("websites")}
            >
              Websites
            </button>
          </nav>
        </div>

        <div className="topbar-right">
          <span className="user-email">{session.user?.email}</span>
          <button type="button" className="btn-secondary" onClick={handleSignOut}>
            Sign Out
          </button>
        </div>
      </header>

      <main className="main-content">
        {activeTab === "submissions" ? (
          <SubmissionsInbox />
        ) : (
          <SitesManager userId={session.user.id} />
        )}
      </main>
    </div>
  );
}
