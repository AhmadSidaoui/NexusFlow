import { LogIn, UserPlus } from "lucide-react";
import { useState } from "react";

export default function AuthPanel({ onLogin, onRegister }) {
  const [mode, setMode] = useState("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setIsSubmitting(true);
    try {
      if (mode === "login") {
        await onLogin(email, password);
      } else {
        await onRegister(email, password);
      }
    } catch (apiError) {
      setError(apiError.message);
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="grid h-screen w-screen place-items-center bg-[#1f1f1f] px-4 text-[#e7e7ea]">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-sm rounded-lg border border-white/10 bg-[#242424] p-5 shadow-2xl shadow-black/45"
      >
        <div className="mb-5 flex items-center gap-3">
          <img
            src="/logo.png"
            alt=""
            className="h-11 w-11 rounded-lg object-cover opacity-80 mix-blend-screen [filter:invert(1)_grayscale(1)_brightness(0.72)_contrast(1.28)]"
          />
          <div>
            <h1 className="text-lg font-semibold">Your Graph Workspace</h1>
            <p className="text-xs text-[#a6a6ad]">Sign in to manage your private nodes.</p>
          </div>
        </div>

        <div className="mb-4 grid grid-cols-2 rounded-md bg-[#1c1c1e] p-1 text-sm">
          <button
            type="button"
            onClick={() => setMode("login")}
            className={`rounded px-3 py-2 transition ${
              mode === "login" ? "bg-[#343438] text-white" : "text-[#a8a8af]"
            }`}
          >
            Login
          </button>
          <button
            type="button"
            onClick={() => setMode("register")}
            className={`rounded px-3 py-2 transition ${
              mode === "register" ? "bg-[#343438] text-white" : "text-[#a8a8af]"
            }`}
          >
            Register
          </button>
        </div>

        <label className="mb-3 block text-xs text-[#c7c7cc]">
          Email
          <input
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            type="email"
            autoComplete="email"
            className="mt-1 w-full rounded-md border border-white/10 bg-[#1a1a1c] px-3 py-2 text-sm text-white outline-none focus:border-[#7dd3fc]/55"
          />
        </label>

        <label className="mb-4 block text-xs text-[#c7c7cc]">
          Password
          <input
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            type="password"
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            className="mt-1 w-full rounded-md border border-white/10 bg-[#1a1a1c] px-3 py-2 text-sm text-white outline-none focus:border-[#7dd3fc]/55"
          />
        </label>

        {error && (
          <div className="mb-3 rounded bg-[#3a2424] px-3 py-2 text-xs text-[#ffd6d6]">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={isSubmitting || !email.trim() || !password}
          className="flex w-full items-center justify-center gap-2 rounded-md bg-[#7dd3fc] px-3 py-2 text-sm font-medium text-[#111114] transition hover:bg-[#a5e5ff] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {mode === "login" ? <LogIn className="h-4 w-4" /> : <UserPlus className="h-4 w-4" />}
          {mode === "login" ? "Login" : "Create account"}
        </button>
      </form>
    </main>
  );
}
