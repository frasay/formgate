import React, { useState } from "react";
import { supabase } from "../supabaseClient.js";
import { FormGateLogo, Icon } from "./BrandAndIcons.jsx";

/**
 * Refined Studio sign-in view with Light / Dark mode toggle and Spanish Yellow CTA.
 */
export default function LoginForm({ theme, onToggleTheme }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setLoading(true);

    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (signInError) {
        setError(signInError.message || "Invalid email or password.");
      }
    } catch {
      setError("Could not reach Supabase. Please check your internet connection.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="login-page">
      <div className="login-topbar">
        <FormGateLogo size="md" showTag />
        <button
          type="button"
          className="btn-secondary btn-sm"
          onClick={onToggleTheme}
          aria-label="Toggle color theme"
        >
          <Icon name={theme === "dark" ? "sun" : "moon"} size={15} />
          <span>{theme === "dark" ? "Light Mode" : "Dark Mode"}</span>
        </button>
      </div>

      <div className="login-stage">
        <div className="login-card">
          <div className="login-header">
            <span className="eyebrow">Private Studio</span>
            <h1>Sign in to FormGate</h1>
            <p className="muted">
              Manage contact submissions, website keys, and monthly usage quotas.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="login-form">
            <label className="form-label">
              Email Address
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                required
                autoComplete="email"
                disabled={loading}
              />
            </label>

            <label className="form-label">
              Password
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                required
                autoComplete="current-password"
                disabled={loading}
              />
            </label>

            {error && <div className="alert-error">{error}</div>}

            <button
              type="submit"
              className="btn-primary btn-full"
              disabled={loading}
            >
              {loading ? "Signing in..." : "Continue to Studio"}
            </button>
          </form>

          <footer className="login-footnote">
            <Icon name="shield" size={14} />
            <span>Protected by Supabase Auth &amp; Row Level Security</span>
          </footer>
        </div>
      </div>
    </div>
  );
}
