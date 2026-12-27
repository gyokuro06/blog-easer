const response = await fetch("/api/status");
if (response.status === 401) location.href = "/login";
