import { http } from "./http";

export type ComputerStatus =
  | "available"
  | "occupied"
  | "maintenance";

export interface ComputerDto {
  id: number;
  number: string;
  typeId: number;
  status: ComputerStatus;
}

export interface ComputersResponseDto {
  items: ComputerDto[];
  page: number;
  total: number;
}

export async function fetchComputers(
  page = 1
): Promise<ComputersResponseDto> {
  const { data } = await http.get<ComputersResponseDto>(
    "/computers",
    {
      params: { page },
    }
  );

  return data;
}

export interface ComputerMutationDto {
  number: string;
  typeId: number;
  status: ComputerStatus;
}

export async function createComputer(
  payload: ComputerMutationDto
): Promise<ComputerDto> {
  const { data } = await http.post<ComputerDto>("/computers", payload);
  return data;
}

export async function updateComputer(
  id: number,
  payload: Partial<ComputerMutationDto>
): Promise<ComputerDto> {
  const { data } = await http.patch<ComputerDto>(`/computers/${id}`, payload);
  return data;
}