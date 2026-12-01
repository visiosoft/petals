import { useCallback, useEffect, useRef, useState } from "react";
import { useFocusEffect } from "expo-router";
import { useAuth, useBookingRoom, useLiveEvent } from "@petals/mobile";
import type { JobAction, JobDetail } from "../lib/types";

/**
 * One job (GET /v1/partner/jobs/:id, incl. gaps and price list), kept live:
 * joins the booking room and reloads on booking.updated / extra_charge.updated.
 */
export function useJob(id: string | undefined) {
  const { api } = useAuth();
  const [job, setJob] = useState<JobDetail | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const [removed, setRemoved] = useState(false);
  const live = useRef(true);

  const reload = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const j = await api.get<JobDetail>(`/v1/partner/jobs/${id}`);
      if (live.current) {
        setJob(j);
        setError(null);
      }
    } catch (e) {
      if (!live.current) return;
      setError(e);
      if ((e as { code?: string }).code === "forbidden") setRemoved(true);
    } finally {
      if (live.current) setLoading(false);
    }
  }, [api, id]);

  useEffect(() => {
    live.current = true;
    void reload();
    return () => {
      live.current = false;
    };
  }, [reload]);

  const first = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (first.current) {
        first.current = false;
        return;
      }
      void reload();
    }, [reload]),
  );

  useBookingRoom(removed ? null : id);
  useLiveEvent<{ id?: string }>("booking.updated", (p) => {
    if (p?.id === id) void reload();
  });
  useLiveEvent<{ bookingId?: string }>("extra_charge.updated", (p) => {
    if (p?.bookingId === id) void reload();
  });
  useLiveEvent<{ bookingId?: string }>("job.removed", (p) => {
    if (p?.bookingId === id) setRemoved(true);
  });

  /** Applies a job action response ({ result, job }) and refreshes gaps. */
  const apply = useCallback(
    <R,>(res: JobAction<R>) => {
      setJob((prev) => ({ ...(prev ?? {}), ...res.job, gaps: prev?.gaps, priceList: prev?.priceList }) as JobDetail);
      void reload();
      return res.result;
    },
    [reload],
  );

  return { job, setJob, error, loading, reload, removed, apply };
}
