import {
  AccessTimeOutlined,
  ComputerOutlined,
  HistoryOutlined,
  PaymentsOutlined,
} from "@mui/icons-material";

import {
  Box,
  Button,
  Typography,
} from "@mui/material";

import { useNavigate } from "react-router-dom";
import { useEffect, useState } from "react";
import { Alert, CircularProgress } from "@mui/material";
import { fetchComputers } from "../../api/computerAPI";
import { fetchComputerTypes } from "../../api/computerTypes";
import { fetchMe, fetchSessions, type SessionDto } from "../../api/clubAPI";
import BookingDialog, { type BookableComputer } from "../../components/BookingDialog/BookingDialog";

import ComputerCard from "../../components/ComputerCard/ComputerCard";

import type {
  Computer,
} from "../../components/ComputerCard/ComputerCard";

import StatCard from "../../components/StatCard/StatCard";

const statusLabels = {
  available: "Свободен",
  occupied: "Занят",
  maintenance: "Обслуживание",
} as const;


export default function Dashboard() {
  const navigate = useNavigate();
  const [computers, setComputers] = useState<Computer[]>([]);
  const [balance, setBalance] = useState<number | null>(null);
  const [sessions, setSessions] = useState<SessionDto[]>([]);
  const [selectedComputer, setSelectedComputer] = useState<BookableComputer | null>(null);
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    let active = true;
    Promise.all([fetchComputers(), fetchComputerTypes(), fetchMe(), fetchSessions()])
      .then(([computerResponse, typeResponse, me, sessionsResponse]) => {
        if (!active) return;
        const typeMap = new Map(typeResponse.items.map((item) => [item.id, item]));
        setComputers(computerResponse.items.slice(0, 8).map((item) => {
          const computerType = typeMap.get(item.typeId);
          return {
            id: item.id,
            name: item.number.replace("PC", "PC "),
            type: (computerType?.name === "VIP" ? "VIP" : "Обычный") as Computer["type"],
            price: computerType?.pricePerHour ?? 100,
            status: statusLabels[item.status] as Computer["status"],
          };
        }));
        setBalance(me.balance);
        setSessions(sessionsResponse.items);
      })
      .catch(() => {
        if (active) setLoadError("Не удалось загрузить данные с сервера. Проверьте доступность backend.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const activeSession = sessions.find((s) => s.status === "active");
  const totalHours = sessions.reduce((sum, s) => sum + s.durationHours, 0);
  const lastSession = sessions[0];
  const formatTime = (iso: string) =>
    new Date(iso).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });

  return (
    <Box
      sx={{
        width: "100%",
        maxWidth: 1440,
        mx: "auto",
      }}
    >
      {/* Heading */}
      <Box
        sx={{
          mb: 3,
        }}
      >
        <Typography
          component="h1"
          sx={{
            fontSize: {
              xs: 24,
              md: 28,
            },

            fontWeight: 700,
            color: "text.primary",
          }}
        >
          Добро пожаловать, Иван
        </Typography>

        <Typography
          sx={{
            mt: 0.5,
            fontSize: 14,
            color: "text.secondary",
          }}
        >
          Управляйте игровыми сессиями
          и компьютерами
        </Typography>
      </Box>

      {/* Statistics */}
      <Box
        sx={{
          display: "grid",

          gridTemplateColumns: {
            xs: "1fr",
            sm: "repeat(2, minmax(0, 1fr))",
            lg: "repeat(4, minmax(0, 1fr))",
          },

          gap: 2,

          mb: 4,
        }}
      >
        <StatCard
          title="Баланс"
          value={balance !== null ? `${balance.toLocaleString("ru-RU")} ₽` : "—"}
          icon={<PaymentsOutlined />}
        />

        <StatCard
          title="Активная сессия"
          value={activeSession ? activeSession.computer.number.replace("PC", "PC ") : "Нет"}
          subtitle={activeSession ? `до ${formatTime(activeSession.endsAt)}` : "Выберите ПК ниже"}
          icon={<ComputerOutlined />}
        />

        <StatCard
          title="Всего часов"
          value={`${totalHours} ч`}
          icon={<AccessTimeOutlined />}
        />

        <StatCard
          title="Последняя сессия"
          value={lastSession ? lastSession.computer.number.replace("PC", "PC ") : "Нет"}
          subtitle={lastSession ? formatTime(lastSession.startedAt) : "Пока нет броней"}
          icon={<HistoryOutlined />}
        />
      </Box>

      {/* Computers header */}
      <Box
        sx={{
          display: "flex",

          alignItems: {
            xs: "flex-start",
            sm: "center",
          },

          justifyContent:
            "space-between",

          flexDirection: {
            xs: "column",
            sm: "row",
          },

          gap: 1,

          mb: 2,
        }}
      >
        <Box>
          <Typography
            component="h2"
            sx={{
              fontSize: 20,
              fontWeight: 700,
              color: "text.primary",
            }}
          >
            Компьютеры
          </Typography>

          <Typography
            sx={{
              mt: 0.25,
              fontSize: 13,
              color: "text.secondary",
            }}
          >
            Выберите доступный компьютер
          </Typography>
        </Box>

        <Button
          variant="text"
          onClick={() =>
            navigate("/computers")
          }
          sx={{
            color: "primary.main",
            fontSize: 13,
            fontWeight: 600,
            px: 1,
          }}
        >
          Все компьютеры →
        </Button>
      </Box>

      {/* Computer cards */}
      {notice && <Alert severity="success" sx={{ mb: 2 }} onClose={() => setNotice("")}>{notice}</Alert>}
      {loadError && <Alert severity="error" sx={{ mb: 2 }}>{loadError}</Alert>}
      {loading ? <Box sx={{ display: "flex", justifyContent: "center", py: 5 }}><CircularProgress /></Box> : <Box
        sx={{
          display: "grid",

          gridTemplateColumns: {
            xs: "1fr",
            sm: "repeat(2, minmax(0, 1fr))",
            lg: "repeat(4, minmax(0, 1fr))",
          },

          gap: 2,
        }}
      >
        {computers.map((computer) => (
          <ComputerCard
            key={computer.id}
            computer={computer}
            onSelect={(pc) =>
              setSelectedComputer({
                id: pc.id,
                number: pc.name.replace(" ", ""),
                typeName: pc.type,
                price: pc.price,
              })
            }
          />
        ))}
      </Box>}
      <BookingDialog
        computer={selectedComputer}
        balance={balance}
        onClose={() => setSelectedComputer(null)}
        onBooked={({ session, balance: nextBalance }) => {
          setBalance(nextBalance);
          setSessions((prev) => [session, ...prev]);
          setComputers((prev) =>
            prev.map((pc) => (pc.id === session.computerId ? { ...pc, status: "Занят" } : pc))
          );
          setNotice(
            `Компьютер ${session.computer.number} забронирован на ${session.durationHours} ч (${session.cost} ₽).`
          );
        }}
      />
    </Box>
  );
}