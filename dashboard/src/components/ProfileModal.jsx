import React, { useRef, useState } from "react";
import { supabase } from "../supabaseClient.js";
import { Icon } from "./BrandAndIcons.jsx";

const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB source limit before client resize

/**
 * Center-crops and resizes an uploaded image file to a crisp 160x160 Retina avatar
 * as a compact JPEG Data URL (~8-14 KB), safe to store in Supabase Auth user_metadata.
 */
function resizeImageToAvatarDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read the selected image."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Unsupported or corrupted image file."));
      img.onload = () => {
        const size = 160;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");

        // Center-crop square from the source image
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;

        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);

        resolve(canvas.toDataURL("image/jpeg", 0.86));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

export function getInitials(name, email) {
  const source = (name || "").trim() || (email || "").split("@")[0] || "FG";
  const parts = source.split(/[\s._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

/**
 * Modal allowing the admin to upload/remove a profile photo and edit their display name.
 * Persisted directly in Supabase Auth user_metadata so it syncs across devices.
 */
export default function ProfileModal({ user, onClose, onSaved, onNotify }) {
  const fileInputRef = useRef(null);
  const currentMeta = user?.user_metadata || {};

  const [displayName, setDisplayName] = useState(
    currentMeta.display_name || currentMeta.full_name || ""
  );
  const [avatarUrl, setAvatarUrl] = useState(currentMeta.avatar_url || "");
  const [processingImage, setProcessingImage] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function handleFileChange(event) {
    const file = event.target.files?.[0];
    if (!file) return;

    setError("");

    if (!file.type.startsWith("image/")) {
      setError("Please select an image file (PNG, JPG, or WebP).");
      return;
    }

    if (file.size > MAX_FILE_BYTES) {
      setError("Please choose an image smaller than 5 MB.");
      return;
    }

    setProcessingImage(true);
    try {
      const dataUrl = await resizeImageToAvatarDataUrl(file);
      setAvatarUrl(dataUrl);
    } catch (err) {
      setError(err.message || "Could not process image.");
    } finally {
      setProcessingImage(false);
      // Reset input so choosing the same file again still triggers onChange
      event.target.value = "";
    }
  }

  async function handleSave(event) {
    event.preventDefault();
    setSaving(true);
    setError("");

    try {
      const { data, error: updateError } = await supabase.auth.updateUser({
        data: {
          display_name: displayName.trim(),
          avatar_url: avatarUrl || "",
        },
      });

      if (updateError) throw updateError;

      if (onSaved && data?.user) {
        onSaved(data.user);
      }
      if (onNotify) {
        onNotify("Profile updated", "success");
      }
      onClose();
    } catch (err) {
      console.error("[FormGate Dashboard] Profile update error:", err);
      setError(err.message || "Could not save profile changes.");
    } finally {
      setSaving(false);
    }
  }

  const initials = getInitials(displayName, user?.email);

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-card modal-compact">
        <header className="modal-header">
          <div>
            <span className="eyebrow">Account</span>
            <h2 id="profile-modal-title">Edit Profile</h2>
          </div>
          <button
            type="button"
            className="btn-icon-only"
            aria-label="Close"
            onClick={onClose}
          >
            <Icon name="x" size={18} />
          </button>
        </header>

        <form onSubmit={handleSave} className="profile-form">
          <div className="avatar-upload-row">
            <div className="avatar-preview-lg">
              {avatarUrl ? (
                <img src={avatarUrl} alt="Profile avatar" />
              ) : (
                <span>{initials}</span>
              )}
            </div>

            <div className="avatar-upload-controls">
              <p className="avatar-upload-title">Profile Photo</p>
              <p className="field-hint">
                Square cropped automatically. PNG, JPG, or WebP up to 5 MB.
              </p>
              <div className="avatar-btn-group">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  onChange={handleFileChange}
                  hidden
                />
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  disabled={processingImage || saving}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Icon name="camera" size={15} />
                  <span>{processingImage ? "Processing..." : "Upload Photo"}</span>
                </button>
                {avatarUrl && (
                  <button
                    type="button"
                    className="btn-ghost btn-sm"
                    disabled={saving}
                    onClick={() => setAvatarUrl("")}
                  >
                    Remove
                  </button>
                )}
              </div>
            </div>
          </div>

          <label className="form-label">
            Display Name
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="e.g., Guy Fraser"
              maxLength={60}
              disabled={saving}
            />
          </label>

          <label className="form-label">
            Email Address
            <input type="email" value={user?.email || ""} disabled />
          </label>

          {error && <div className="alert-error">{error}</div>}

          <footer className="modal-footer">
            <button
              type="button"
              className="btn-secondary"
              onClick={onClose}
              disabled={saving}
            >
              Cancel
            </button>
            <button type="submit" className="btn-primary" disabled={saving}>
              {saving ? "Saving..." : "Save Profile"}
            </button>
          </footer>
        </form>
      </div>
    </div>
  );
}
