import { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Typography,
} from "@mui/material";
import { createSession, extractApiError, type SessionDto } from "../../api/clubAPI";

export interface BookableComputer {
  id: number;
  number: string;
  typeName: string;
  price: number;
}

interface BookingDialogProps {
  computer: BookableComputer | null;
  balance: number | null;
  onClose: () => void;
  onBooked: (result: { session: SessionDto; balance: number }) => void;
}

const HOUR_OPTIONS = [1, 2, 3, 4, 6];

export default function BookingDialog({
  computer,
  balance,
  onClose,
  onBooked,
}: BookingDialogProps) {
  const navigate = useNavigate();
  const [hours, setHours] = useState(2);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  if (!computer) return null;

  const cost = computer.price * hours;
  const notEnoughBalance = balance !== null && balance < cost;

  const handleConfirm = async () => {
    setSubmitting(true);
    setError("");
    try {
      const result = await createSession(computer.id, hours);
      onBooked(result);
      onClose();
    } catch (err) {
      setError(extractApiError(err, "Не удалось забронировать компьютер."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open onClose={() => !submitting && onClose()} maxWidth="xs" fullWidth>
      <DialogTitle sx={{ fontWeight: 750 }}>
        Бронирование {computer.number}
      </DialogTitle>
      <DialogContent sx={{ display: "grid", gap: 2, pt: "8px !important" }}>
        <Typography sx={{ fontSize: 14, color: "text.secondary" }}>
          Тариф: <strong>{computer.typeName}</strong> · {computer.price} ₽ / час
        </Typography>

        <Box>
          <Typography sx={{ fontSize: 13, fontWeight: 600, mb: 1 }}>
            Длительность сессии
          </Typography>
          <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
            {HOUR_OPTIONS.map((h) => (
              <Chip
                key={h}
                label={`${h} ч`}
                clickable
                color={hours === h ? "primary" : "default"}
                variant={hours === h ? "filled" : "outlined"}
                onClick={() => {
                  setHours(h);
                  setError("");
                }}
              />
            ))}
          </Box>
        </Box>

        <Box sx={{ p: 2, bgcolor: "#F7F8FC", borderRadius: 2, display: "grid", gap: 0.5 }}>
          <Box sx={{ display: "flex", justifyContent: "space-between" }}>
            <Typography sx={{ fontSize: 13, color: "text.secondary" }}>К оплате</Typography>
            <Typography sx={{ fontSize: 16, fontWeight: 750 }}>
              {cost.toLocaleString("ru-RU")} ₽
            </Typography>
          </Box>
          {balance !== null && (
            <Box sx={{ display: "flex", justifyContent: "space-between" }}>
              <Typography sx={{ fontSize: 13, color: "text.secondary" }}>Ваш баланс</Typography>
              <Typography sx={{ fontSize: 14, fontWeight: 600 }}>
                {balance.toLocaleString("ru-RU")} ₽
              </Typography>
            </Box>
          )}
        </Box>

        {notEnoughBalance && (
          <Alert
            severity="warning"
            action={
              <Button
                size="small"
                color="inherit"
                onClick={() => {
                  onClose();
                  navigate("/profile");
                }}
              >
                Пополнить
              </Button>
            }
          >
            Недостаточно средств на балансе.
          </Alert>
        )}

        {error && <Alert severity="error">{error}</Alert>}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5 }}>
        <Button onClick={onClose} disabled={submitting}>
          Отмена
        </Button>
        <Button
          variant="contained"
          onClick={() => void handleConfirm()}
          disabled={submitting || notEnoughBalance}
        >
          {submitting ? "Бронируем..." : `Забронировать за ${cost} ₽`}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
