import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import authFetch from "./authFetch";

// export const useAuth = () => {
//   return useQuery({
//     queryKey: ["me"],
//     queryFn: async () => {
//       const res = await authFetch.get("/auth/me");
//       localStorage.setItem("Utype", res.data.user.role);
//       localStorage.setItem("OwId", res.data.user.id);
//       localStorage.setItem("username", res.data.user.firstname);
//       return res.data;
//     },
//     retry: false,
//     staleTime: 5 * 60 * 1000,
//     gcTime: 10 * 60 * 1000,
//     enabled: true,
//   });
// };
export const useAuth = () => {

  return useQuery({

    queryKey:["me"],

    queryFn: async()=>{

      const res = await authFetch.get("/auth/me");


      localStorage.setItem(
        "OwId",
        res.data.id
      );


      localStorage.setItem(
        "username",
        res.data.firstName
      );


      return res.data;
    },


    retry:false,

    staleTime:5 * 60 * 1000,

    gcTime:10 * 60 * 1000,

    enabled: !!localStorage.getItem("accessToken"),

  });

};
export interface LoginCredentials {
  email: string;
  password: string;
}

export interface AuthResponse {
  accessToken: string;
  refreshToken: string;
  user: {
    id: string;
    email: string;
    name: string;
  };
}

export interface RegisterCredentials {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
}

export const useLogin = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (credentials: LoginCredentials) => {
      const res = await authFetch.post<AuthResponse>("/auth/login", credentials);
      return res.data;
    },
    onSuccess: (data) => {
      localStorage.setItem("accessToken", data.accessToken);
      if (data.refreshToken) {
        localStorage.setItem("refreshToken", data.refreshToken);
      }
      queryClient.clear();
      queryClient.invalidateQueries({ queryKey: ["me"] });
    },
  });
};

export const useRegister = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (credentials: RegisterCredentials) => {
      // 1. Register user
      await authFetch.post("/auth/register", credentials);
      // 2. Auto-login to obtain session tokens
      const res = await authFetch.post<AuthResponse>("/auth/login", {
        email: credentials.email,
        password: credentials.password,
      });
      return res.data;
    },
    onSuccess: (data) => {
      localStorage.setItem("accessToken", data.accessToken);
      if (data.refreshToken) {
        localStorage.setItem("refreshToken", data.refreshToken);
      }
      queryClient.clear();
      queryClient.invalidateQueries({ queryKey: ["me"] });
    },
  });
};

export const useLogout = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      try {
        await authFetch.post("/auth/logout");
      } catch (e) {
        console.warn("Server-side logout failed, proceeding with client-side cleanup", e);
      }
    },
    onSuccess: () => {
      localStorage.removeItem("accessToken");
      localStorage.removeItem("refreshToken");
      localStorage.removeItem("username");
      localStorage.removeItem("OwId");
      localStorage.removeItem("Utype");
      queryClient.clear();
    },
  });
};

export const userLogin = (credentials: LoginCredentials) => {
  return authFetch.post<AuthResponse>("/auth/login", credentials);
}