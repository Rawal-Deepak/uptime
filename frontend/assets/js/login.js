import { animate, stagger } from "motion";
import { loginAdmin } from "./api/auth.js";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function prefersReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function showFeedback(el, message, isError) {
  if (!el) return;
  el.textContent = message;
  el.classList.remove(
    "hidden",
    "border-rose-500/40",
    "bg-rose-500/10",
    "text-rose-300",
    "border-brand/40",
    "bg-brand/10",
    "text-brand-light"
  );

  if (isError) {
    el.classList.add("border-rose-500/40", "bg-rose-500/10", "text-rose-300");
  } else {
    el.classList.add("border-brand/40", "bg-brand/10", "text-brand-light");
  }
}

function hideFeedback(el) {
  el?.classList.add("hidden");
}

function initLoginPage() {
  const heroItems = document.querySelectorAll(".login-hero-item");
  const card = document.getElementById("login-card");
  const form = document.getElementById("login-form");

  const emailInput = document.getElementById("login-email");
  const emailValidCheck = document.getElementById("email-valid-check");
  const passwordInput = document.getElementById("login-password");
  const togglePasswordBtn = document.getElementById("toggle-password-btn");
  const eyeOpen = document.getElementById("eye-open-icon");
  const eyeClosed = document.getElementById("eye-closed-icon");
  const submitBtn = document.getElementById("login-submit-btn");
  const submitLabel = document.getElementById("login-submit-label");
  const feedbackEl = document.getElementById("login-feedback");

  let isSubmitting = false;

  if (!prefersReducedMotion()) {
    if (heroItems.length > 0) {
      animate(
        heroItems,
        { opacity: [0, 1], y: [12, 0] },
        { duration: 0.34, delay: stagger(0.06), ease: [0.16, 1, 0.3, 1] }
      );
    }
    if (card) {
      animate(
        card,
        { opacity: [0, 1], y: [14, 0] },
        { duration: 0.34, delay: 0.08, ease: [0.16, 1, 0.3, 1] }
      );
    }
  }

  function syncEmailValidation() {
    if (!emailInput) return false;
    const isValid = EMAIL_PATTERN.test(emailInput.value.trim());
    emailValidCheck?.classList.toggle("hidden", !isValid);
    return isValid;
  }

  function setSubmitting(submitting) {
    isSubmitting = submitting;
    if (submitBtn) submitBtn.disabled = submitting;
    if (submitLabel) submitLabel.textContent = submitting ? "Signing in..." : "Sign in";
  }

  emailInput?.addEventListener("input", () => {
    hideFeedback(feedbackEl);
    syncEmailValidation();
  });

  passwordInput?.addEventListener("input", () => {
    hideFeedback(feedbackEl);
  });

  togglePasswordBtn?.addEventListener("click", () => {
    if (!passwordInput) return;
    const isPassword = passwordInput.type === "password";
    passwordInput.type = isPassword ? "text" : "password";
    togglePasswordBtn.setAttribute("aria-pressed", String(isPassword));
    togglePasswordBtn.setAttribute(
      "aria-label",
      isPassword ? "Hide password" : "Show password"
    );
    eyeOpen?.classList.toggle("hidden", isPassword);
    eyeClosed?.classList.toggle("hidden", !isPassword);
  });

  form?.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (isSubmitting) return;

    const email = emailInput?.value.trim().toLowerCase() ?? "";
    const password = passwordInput?.value ?? "";

    if (!email || !password) {
      showFeedback(feedbackEl, "Email and password are required.", true);
      return;
    }

    if (!syncEmailValidation()) {
      showFeedback(feedbackEl, "Please enter a valid email address.", true);
      emailInput?.focus();
      return;
    }

    hideFeedback(feedbackEl);
    setSubmitting(true);

    try {
      const response = await loginAdmin({ email, password });
      showFeedback(feedbackEl, response?.message || "Login successful.", false);
      setTimeout(() => {
        window.location.assign("/portal-management");
      }, 300);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Unable to sign in right now.";
      showFeedback(feedbackEl, message, true);
      setSubmitting(false);
    }
  });
}

document.addEventListener("DOMContentLoaded", initLoginPage);
