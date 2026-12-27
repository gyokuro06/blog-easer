const form = document.getElementById("loginForm");
const error = document.getElementById("error");

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  error.hidden = true;
  const response = await fetch("/api/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password: document.getElementById("password").value }),
  });
  if (!response.ok) {
    const data = await response.json();
    error.hidden = false;
    error.textContent = data.error || "ログインできませんでした";
    return;
  }
  location.href = "/";
});
