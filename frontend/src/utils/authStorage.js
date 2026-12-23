let memoryToken = null;
let memoryUser = null;

export const getAuthToken = () => {
  try { return localStorage.getItem("token") || memoryToken; } catch { return memoryToken; }
};

export const getStoredUser = () => {
  try {
    return JSON.parse(localStorage.getItem("user") || "null") || memoryUser;
  } catch {
    try { localStorage.removeItem("user"); } catch { /* Storage is unavailable. */ }
    return memoryUser;
  }
};

export const storeSession = (token, user) => {
  memoryToken = token;
  memoryUser = user;
  try {
    localStorage.setItem("token", token);
    localStorage.setItem("user", JSON.stringify(user));
    return true;
  } catch {
    return false;
  }
};

export const clearSession = () => {
  memoryToken = null;
  memoryUser = null;
  try {
    localStorage.removeItem("token");
    localStorage.removeItem("user");
  } catch {
    // Session state still clears in memory if storage is unavailable.
  }
};
