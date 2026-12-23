import { createContext, useContext, useState, useEffect } from "react";
import { loginAPI, registerEmployeeAPI, getMeAPI } from "../services/api";
import toast from "react-hot-toast";
import { clearSession, getAuthToken, getStoredUser, storeSession } from "../utils/authStorage";

const AuthContext = createContext();
let authCheckPromise;

export const useAuth = () => useContext(AuthContext);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    checkAuth().then((verifiedUser) => {
      if (mounted) setUser(verifiedUser);
    }).finally(() => {
      if (mounted) setLoading(false);
    });
    return () => { mounted = false; };
  }, []);

  const checkAuth = async () => {
    if (!getAuthToken()) return null;
    try {
      authCheckPromise ||= getMeAPI().then((res) => res.data.user);
      return await authCheckPromise;
    } catch (error) {
      if (error.response?.status === 401) {
        clearSession();
        return null;
      }
      return getStoredUser();
    } finally {
      authCheckPromise = null;
    }
  };

  const login = async (email, password) => {
    try {
      const res = await loginAPI({ email, password });
      const { token, user: userData } = res.data;

      storeSession(token, userData);
      setUser(userData);

      toast.success(`Welcome back, ${userData.name}!`);
      return userData;
    } catch (error) {
      const msg = error.response?.data?.message || "Login failed";
      toast.error(msg);
      throw error;
    }
  };

  const register = async (formData) => {
    try {
      const res = await registerEmployeeAPI(formData);
      const { token, user: userData } = res.data;

      storeSession(token, userData);
      setUser(userData);

      toast.success("Registration successful! Welcome aboard!");
      return userData;
    } catch (error) {
      const msg = error.response?.data?.message || "Registration failed";
      toast.error(msg);
      throw error;
    }
  };

  const logout = () => {
    clearSession();
    setUser(null);
    toast.success("Logged out successfully");
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        setUser,
        login,
        register,
        logout,
        loading,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};
