import { useQuery } from "@tanstack/react-query";
import authFetch from "./authFetch"
import type { StudentHealthRecord } from "../page/util/types";


export const useStudentRecords = (userId: string | null) => {
  return useQuery({
    queryKey: ["studentRecords", userId],
    queryFn: async () => {
      if (!userId) return [] as StudentHealthRecord[];
      const res = await authFetch.get<StudentHealthRecord[]>(`/health/user/${userId}`);
      return res.data;
    },
    enabled: !!userId,
  });
};


export const createpredication = async (userId: string, record: Omit<StudentHealthRecord, 'id' | 'calculationTimestamp'>) => {
  const res = await authFetch.post<StudentHealthRecord>(`/health/create-predication/${userId}`, record);
  return res.data;
}