"use client";

import { createContext, useContext, useState } from "react";

export type LoginData = {
  success: boolean;
  message?: string;
  user?: {
    id: string;
    name: string;
    email: string;
    role: "user" | "admin";
  };
};

type AuthContextType = {
  loginData: LoginData | null;
  setLoginData: (data: LoginData | null) => void;
};

const AuthContext = createContext<AuthContextType | null>(null);

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [loginData, setLoginData] = useState<LoginData | null>(null);

  return (
    <AuthContext.Provider value={{ loginData, setLoginData }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
};