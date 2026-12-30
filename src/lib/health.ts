import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { api } from "@/lib/hms-api"

export * from "./health-types"
import type { HealthItem, HealthKind } from "./health-types"

const key = (patientId: string) => ["health", patientId]

export function useHealth(patientId: string | undefined) {
  return useQuery({
    queryKey: key(patientId ?? ""),
    queryFn: () => api<HealthItem[]>(`patients/${patientId}/health`),
    enabled: !!patientId,
  })
}

export function useHealthChange(patientId: string) {
  const queryClient = useQueryClient()
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: key(patientId) })
  const add = useMutation({
    mutationFn: (item: { kind: HealthKind; name: string; note?: string }) =>
      api<HealthItem>(`patients/${patientId}/health`, item),
    onSuccess: refresh,
  })
  const remove = useMutation({
    mutationFn: (id: string) =>
      api(`patients/${patientId}/health/${id}`, {}, "DELETE"),
    onSuccess: refresh,
  })
  return { add, remove }
}
