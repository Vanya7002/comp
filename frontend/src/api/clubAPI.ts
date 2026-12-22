import axios from "axios";
import { http } from "./http";

export interface MeDto {
  id: string;
  email: string;
  name: string | null;
  balance: number;
}

export interface SessionDto {
  id: number;
  computerId: number;
  durationHours: number;
  cost: number;
  status: "active" | "completed";
  startedAt: string;
  endsAt: string;
  finishedAt: string | null;
  computer: {
    id: number;
    number: string;
    status: "available" | "occupied" | "maintenance";
    type: {
      id: number;
      name: string;
      pricePerHour: number;
    };
  };
  user: {
    id: string;
    name: string | null;
    email: string;
  };
}

export interface SessionsResponseDto {
  items: SessionDto[];
  total: number;
}

function emitBalance(balance: number) {
  window.dispatchEvent(new CustomEvent<number>("club:balance", { detail: balance }));
}

export async function fetchMe(): Promise<MeDto> {
  const { data } = await http.get<MeDto>("/me");
  emitBalance(data.balance);
  return data;
}

export async function topupBalance(amount: number): Promise<MeDto> {
  const { data } = await http.post<MeDto>("/me/topup", { amount });
  emitBalance(data.balance);
  return data;
}

export async function fetchSessions(
  status?: "active" | "completed"
): Promise<SessionsResponseDto> {
  const { data } = await http.get<SessionsResponseDto>("/sessions", {
    params: status ? { status } : undefined,
  });
  return data;
}

export async function createSession(
  computerId: number,
  durationHours: number
): Promise<{ session: SessionDto; balance: number }> {
  const { data } = await http.post<{ session: SessionDto; balance: number }>(
    "/sessions",
    { computerId, durationHours }
  );
  emitBalance(data.balance);
  return data;
}

export async function finishSession(
  sessionId: number
): Promise<{ session: SessionDto }> {
  const { data } = await http.post<{ session: SessionDto }>(
    `/sessions/${sessionId}/finish`
  );
  return data;
}

export interface StatisticsDto {
  totalComputers: number;
  availableComputers: number;
  occupiedComputers: number;
  maintenanceComputers: number;
  activeSessions: number;
  totalSessions: number;
  todaySessions: number;
  todayRevenue: number;
  totalRevenue: number;
  utilization: {
    overallPercent: number;
    byType: Array<{
      typeId: number;
      name: string;
      total: number;
      occupied: number;
      available: number;
      percent: number;
    }>;
  };
}

export async function fetchStatistics(): Promise<StatisticsDto> {
  const { data } = await http.get<StatisticsDto>("/statistics");
  return data;
}

export function extractApiError(err: unknown, fallback: string): string {
  if (axios.isAxiosError(err)) {
    const detail = (err.response?.data as { detail?: string } | undefined)?.detail;
    if (detail) return detail;
  }
  return fallback;
}
