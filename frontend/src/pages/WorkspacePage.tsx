import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  Add,
  Search,
  Download,
  FilterList,
  ComputerOutlined,
  AccountCircleOutlined,
  EditOutlined,
  CheckCircleOutlined,
  StopCircleOutlined,
} from "@mui/icons-material";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  InputAdornment,
  MenuItem,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from "@mui/material";
import { useAuth } from "../context/auth";
import {
  createComputer,
  fetchComputers,
  updateComputer,
  type ComputerDto,
} from "../api/computerAPI";
import { fetchComputerTypes, type ComputerTypeDto } from "../api/computerTypes";
import {
  extractApiError,
  fetchMe,
  fetchSessions,
  fetchStatistics,
  finishSession,
  topupBalance,
  type SessionDto,
  type StatisticsDto,
} from "../api/clubAPI";
import BookingDialog, { type BookableComputer } from "../components/BookingDialog/BookingDialog";

type ComputerStatus = "available" | "occupied" | "maintenance";

const statusLabel: Record<ComputerStatus, string> = {
  available: "Свободен",
  occupied: "Занят",
  maintenance: "Обслуживание",
};

const statusColor: Record<ComputerStatus, "success" | "error" | "warning"> = {
  available: "success",
  occupied: "error",
  maintenance: "warning",
};

const users = [
  { id: 1, name: "Иван Петров", email: "ivan@example.com", role: "Клиент", balance: "1 500 ₽", state: "Активен" },
  { id: 2, name: "Анна Смирнова", email: "anna@example.com", role: "Клиент", balance: "850 ₽", state: "Активен" },
  { id: 3, name: "Дмитрий Козлов", email: "dmitry@example.com", role: "Клиент", balance: "320 ₽", state: "Активен" },
  { id: 4, name: "Администратор", email: "admin@club.local", role: "Администратор", balance: "—", state: "Активен" },
];

const titleByPath: Record<string, string> = {
  "/computers": "Компьютеры",
  "/sessions": "Сессии",
  "/history": "История посещений",
  "/profile": "Мой профиль",
  "/admin/computers": "Управление компьютерами",
  "/admin/users": "Пользователи",
  "/admin/sessions": "Управление сессиями",
  "/admin/statistics": "Статистика клуба",
  "/settings": "Настройки",
};

const TOPUP_PRESETS = [500, 1000, 2000, 5000];

function formatDateTime(iso: string) {
  return new Date(iso).toLocaleString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function PageHeading({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle: string;
  action?: ReactNode;
}) {
  return (
    <Box
      sx={{
        display: "flex",
        alignItems: { xs: "flex-start", sm: "center" },
        justifyContent: "space-between",
        flexDirection: { xs: "column", sm: "row" },
        gap: 1.5,
        mb: 3,
      }}
    >
      <Box>
        <Typography component="h1" sx={{ fontSize: { xs: 24, md: 28 }, fontWeight: 750 }}>
          {title}
        </Typography>
        <Typography sx={{ mt: 0.5, color: "text.secondary", fontSize: 14 }}>
          {subtitle}
        </Typography>
      </Box>
      {action}
    </Box>
  );
}

function Metric({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <Card>
      <CardContent>
        <Typography color="text.secondary" sx={{ fontSize: 13 }}>
          {label}
        </Typography>
        <Typography sx={{ fontSize: 27, fontWeight: 750, mt: 1 }}>{value}</Typography>
        <Typography sx={{ fontSize: 12, color: "text.secondary", mt: 0.5 }}>{note}</Typography>
      </CardContent>
    </Card>
  );
}

function SimpleTable({ headers, rows }: { headers: string[]; rows: (string | ReactNode)[][] }) {
  return (
    <TableContainer
      component={Paper}
      sx={{ border: "1px solid", borderColor: "divider", borderRadius: 2, boxShadow: "none" }}
    >
      <Table size="medium">
        <TableHead>
          <TableRow sx={{ bgcolor: "#F8F9FC" }}>
            {headers.map((header) => (
              <TableCell
                key={header}
                sx={{ fontSize: 12, fontWeight: 700, color: "text.secondary", whiteSpace: "nowrap" }}
              >
                {header}
              </TableCell>
            ))}
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map((row, i) => (
            <TableRow key={i} hover>
              {row.map((cell, j) => (
                <TableCell key={j} sx={{ fontSize: 13, whiteSpace: "nowrap" }}>
                  {cell}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}

export default function WorkspacePage() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { user, update } = useAuth();
  const title = titleByPath[pathname] ?? "Раздел клуба";

  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [type, setType] = useState("all");
  const [name, setName] = useState(user?.name ?? "Иван Петров");
  const [email, setEmail] = useState("ivan@example.com");
  const [saved, setSaved] = useState(false);

  // Real balance & top-up state
  const [balance, setBalance] = useState<number | null>(null);
  const [topupOpen, setTopupOpen] = useState(false);
  const [topupAmount, setTopupAmount] = useState("1000");
  const [topupBusy, setTopupBusy] = useState(false);
  const [topupError, setTopupError] = useState("");
  const [topupSuccess, setTopupSuccess] = useState("");

  // Real computers & booking state
  const [computers, setComputers] = useState<ComputerDto[]>([]);
  const [computerTypes, setComputerTypes] = useState<ComputerTypeDto[]>([]);
  const [computerPrices, setComputerPrices] = useState<Record<number, number>>({});
  const [computerTypeNames, setComputerTypeNames] = useState<Record<number, string>>({});
  const [computersLoading, setComputersLoading] = useState(false);
  const [computersError, setComputersError] = useState("");
  const [selectedComputer, setSelectedComputer] = useState<BookableComputer | null>(null);
  const [bookingNotice, setBookingNotice] = useState("");

  // Admin add/edit computer dialog state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingPcId, setEditingPcId] = useState<number | null>(null);
  const [pcNumber, setPcNumber] = useState("");
  const [pcTypeId, setPcTypeId] = useState<number>(1);
  const [pcStatus, setPcStatus] = useState<ComputerStatus>("available");
  const [editorBusy, setEditorBusy] = useState(false);
  const [editorError, setEditorError] = useState("");

  // Real sessions state
  const [sessions, setSessions] = useState<SessionDto[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [sessionsError, setSessionsError] = useState("");
  const [finishingId, setFinishingId] = useState<number | null>(null);

  // Real statistics state
  const [stats, setStats] = useState<StatisticsDto | null>(null);
  const [statsLoading, setStatsLoading] = useState(false);
  const [statsError, setStatsError] = useState("");

  useEffect(() => {
    if (pathname !== "/profile" && pathname !== "/computers" && pathname !== "/admin/computers") {
      return;
    }
    let active = true;
    fetchMe()
      .then((me) => {
        if (!active) return;
        setBalance(me.balance);
        if (me.name) setName(me.name);
        setEmail(me.email);
      })
      .catch(() => {
        // Balance load error is handled gracefully via fallback text
      });
    return () => {
      active = false;
    };
  }, [pathname]);

  useEffect(() => {
    if (pathname !== "/computers" && pathname !== "/admin/computers") return;
    let active = true;
    const load = async () => {
      setComputersLoading(true);
      setComputersError("");
      try {
        const [computerResponse, typeResponse] = await Promise.all([
          fetchComputers(),
          fetchComputerTypes(),
        ]);
        if (!active) return;
        setComputers(computerResponse.items);
        setComputerTypes(typeResponse.items);
        setComputerPrices(
          Object.fromEntries(typeResponse.items.map((item) => [item.id, item.pricePerHour]))
        );
        setComputerTypeNames(
          Object.fromEntries(typeResponse.items.map((item) => [item.id, item.name]))
        );
      } catch {
        if (active) setComputersError("Не удалось загрузить компьютеры с сервера.");
      } finally {
        if (active) setComputersLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [pathname]);

  useEffect(() => {
    if (pathname !== "/sessions" && pathname !== "/history" && pathname !== "/admin/sessions") {
      return;
    }
    let active = true;
    const statusFilter =
      pathname === "/sessions" ? "active" : pathname === "/history" ? "completed" : undefined;
    const load = async () => {
      setSessionsLoading(true);
      setSessionsError("");
      try {
        const res = await fetchSessions(statusFilter);
        if (active) setSessions(res.items);
      } catch {
        if (active) setSessionsError("Не удалось загрузить сессии с сервера.");
      } finally {
        if (active) setSessionsLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [pathname]);

  useEffect(() => {
    if (pathname !== "/admin/statistics") return;
    let active = true;
    const load = async () => {
      setStatsLoading(true);
      setStatsError("");
      try {
        const data = await fetchStatistics();
        if (active) setStats(data);
      } catch {
        if (active) setStatsError("Не удалось загрузить статистику с сервера.");
      } finally {
        if (active) setStatsLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [pathname]);

  const filteredComputers = useMemo(
    () =>
      computers
        .filter(
          (pc) =>
            pc.number.toLowerCase().includes(query.toLowerCase()) &&
            (status === "all" || pc.status === status) &&
            (type === "all" || String(pc.typeId) === type)
        )
        .map((pc) => ({
          ...pc,
          typeName: computerTypeNames[pc.typeId] ?? "Неизвестный тип",
          price: computerPrices[pc.typeId] ?? 0,
        })),
    [computers, query, status, type, computerPrices, computerTypeNames]
  );

  const handleTopupSubmit = async () => {
    const amount = Number(topupAmount);
    if (!Number.isInteger(amount) || amount < 100 || amount > 50000) {
      setTopupError("Введите целую сумму от 100 до 50 000 ₽.");
      return;
    }
    setTopupBusy(true);
    setTopupError("");
    try {
      const updated = await topupBalance(amount);
      setBalance(updated.balance);
      setTopupSuccess(`Баланс пополнен на ${amount.toLocaleString("ru-RU")} ₽.`);
      setTopupOpen(false);
    } catch (err) {
      setTopupError(extractApiError(err, "Не удалось пополнить баланс."));
    } finally {
      setTopupBusy(false);
    }
  };

  const handleFinishSession = async (sessionId: number) => {
    setFinishingId(sessionId);
    setSessionsError("");
    try {
      const { session } = await finishSession(sessionId);
      setSessions((prev) =>
        pathname === "/sessions"
          ? prev.filter((item) => item.id !== sessionId)
          : prev.map((item) => (item.id === sessionId ? session : item))
      );
    } catch (err) {
      setSessionsError(extractApiError(err, "Не удалось завершить сессию."));
    } finally {
      setFinishingId(null);
    }
  };

  const openCreateComputer = () => {
    const nextNum = `PC${String(computers.length + 1).padStart(2, "0")}`;
    setEditingPcId(null);
    setPcNumber(nextNum);
    setPcTypeId(computerTypes[0]?.id ?? 1);
    setPcStatus("available");
    setEditorError("");
    setEditorOpen(true);
  };

  const openEditComputer = (pc: ComputerDto) => {
    setEditingPcId(pc.id);
    setPcNumber(pc.number);
    setPcTypeId(pc.typeId);
    setPcStatus(pc.status);
    setEditorError("");
    setEditorOpen(true);
  };

  const handleSaveComputer = async () => {
    const trimmed = pcNumber.trim();
    if (!trimmed) {
      setEditorError("Введите номер компьютера (например, PC16).");
      return;
    }
    setEditorBusy(true);
    setEditorError("");
    try {
      if (editingPcId === null) {
        const created = await createComputer({
          number: trimmed,
          typeId: pcTypeId,
          status: pcStatus,
        });
        setComputers((prev) => [...prev, created]);
        setBookingNotice(`Компьютер ${created.number} добавлен.`);
      } else {
        const updated = await updateComputer(editingPcId, {
          number: trimmed,
          typeId: pcTypeId,
          status: pcStatus,
        });
        setComputers((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
        setBookingNotice(`Компьютер ${updated.number} обновлён.`);
      }
      setEditorOpen(false);
    } catch (err) {
      setEditorError(extractApiError(err, "Не удалось сохранить компьютер."));
    } finally {
      setEditorBusy(false);
    }
  };

  if (pathname === "/profile") {
    return (
      <Box sx={{ maxWidth: 900, mx: "auto" }}>
        <PageHeading title={title} subtitle="Информация вашей учётной записи и баланс" />
        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "300px 1fr" }, gap: 2.5 }}>
          <Card>
            <CardContent sx={{ textAlign: "center", p: 3 }}>
              <Box
                sx={{
                  mx: "auto",
                  width: 76,
                  height: 76,
                  borderRadius: "50%",
                  display: "grid",
                  placeItems: "center",
                  bgcolor: "primary.light",
                  color: "primary.main",
                  mb: 1.5,
                }}
              >
                <AccountCircleOutlined sx={{ fontSize: 38 }} />
              </Box>
              <Typography sx={{ fontWeight: 750, fontSize: 18 }}>{name}</Typography>
              <Typography color="text.secondary" sx={{ fontSize: 13, mt: 0.5 }}>
                {email}
              </Typography>
              <Chip label="Клиент клуба" color="primary" variant="outlined" sx={{ mt: 2 }} />
              <Box sx={{ mt: 3, p: 2, bgcolor: "#F7F8FC", borderRadius: 2 }}>
                <Typography color="text.secondary" sx={{ fontSize: 12 }}>
                  Текущий баланс
                </Typography>
                <Typography sx={{ fontSize: 27, fontWeight: 750, mt: 0.5 }}>
                  {balance !== null ? `${balance.toLocaleString("ru-RU")} ₽` : "—"}
                </Typography>
                <Button
                  fullWidth
                  variant="contained"
                  sx={{ mt: 1.5 }}
                  onClick={() => {
                    setTopupError("");
                    setTopupOpen(true);
                  }}
                >
                  Пополнить баланс
                </Button>
              </Box>
              {topupSuccess && (
                <Alert
                  severity="success"
                  sx={{ mt: 2, textAlign: "left" }}
                  onClose={() => setTopupSuccess("")}
                >
                  {topupSuccess}
                </Alert>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardContent sx={{ p: 3 }}>
              <Typography sx={{ fontWeight: 750, fontSize: 17, mb: 2 }}>Личные данные</Typography>
              <Box
                component="form"
                onSubmit={(e) => {
                  e.preventDefault();
                  update({ name });
                  setSaved(true);
                }}
                sx={{ display: "grid", gap: 2 }}
              >
                <TextField
                  label="ФИО"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  fullWidth
                />
                <TextField
                  label="Email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  fullWidth
                />
                <TextField label="Телефон" defaultValue="+7 (900) 123-45-67" fullWidth />
                <Button
                  type="submit"
                  variant="contained"
                  sx={{ justifySelf: "start" }}
                  startIcon={<CheckCircleOutlined />}
                >
                  Сохранить изменения
                </Button>
                {saved && <Alert severity="success">Изменения сохранены в текущем интерфейсе.</Alert>}
              </Box>
            </CardContent>
          </Card>
        </Box>

        <Dialog open={topupOpen} onClose={() => !topupBusy && setTopupOpen(false)} maxWidth="xs" fullWidth>
          <DialogTitle sx={{ fontWeight: 750 }}>Пополнение баланса</DialogTitle>
          <DialogContent sx={{ display: "grid", gap: 2, pt: "8px !important" }}>
            <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
              {TOPUP_PRESETS.map((preset) => (
                <Chip
                  key={preset}
                  label={`+${preset.toLocaleString("ru-RU")} ₽`}
                  clickable
                  color={Number(topupAmount) === preset ? "primary" : "default"}
                  variant={Number(topupAmount) === preset ? "filled" : "outlined"}
                  onClick={() => {
                    setTopupAmount(String(preset));
                    setTopupError("");
                  }}
                />
              ))}
            </Box>
            <TextField
              label="Сумма пополнения (₽)"
              type="number"
              value={topupAmount}
              onChange={(e) => {
                setTopupAmount(e.target.value);
                setTopupError("");
              }}
              slotProps={{ htmlInput: { min: 100, max: 50000, step: 100 } }}
              fullWidth
            />
            {topupError && <Alert severity="error">{topupError}</Alert>}
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 2.5 }}>
            <Button onClick={() => setTopupOpen(false)} disabled={topupBusy}>
              Отмена
            </Button>
            <Button variant="contained" onClick={() => void handleTopupSubmit()} disabled={topupBusy}>
              {topupBusy ? "Пополняем..." : "Пополнить"}
            </Button>
          </DialogActions>
        </Dialog>
      </Box>
    );
  }

  if (pathname === "/settings") {
    return (
      <Box sx={{ maxWidth: 900 }}>
        <PageHeading title={title} subtitle="Настройте отображение и уведомления" />
        <Card>
          <CardContent sx={{ display: "grid", gap: 2.5 }}>
            <Typography sx={{ fontWeight: 750 }}>Уведомления</Typography>
            {[
              "Уведомления о начале и завершении сессии",
              "Сообщения об акциях клуба",
              "Получать уведомления о низком балансе",
            ].map((label, i) => (
              <Box
                key={label}
                sx={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 2,
                  pb: 2,
                  borderBottom: i < 2 ? "1px solid #E5E7EB" : 0,
                }}
              >
                <Typography sx={{ fontSize: 14 }}>{label}</Typography>
                <Chip
                  label={i === 1 ? "Выключено" : "Включено"}
                  color={i === 1 ? "default" : "success"}
                  variant="outlined"
                />
              </Box>
            ))}
            <Alert severity="info">
              Настройки пока сохраняются только в интерфейсе. Синхронизация появится после подключения сервера.
            </Alert>
          </CardContent>
        </Card>
      </Box>
    );
  }

  if (pathname === "/admin/statistics") {
    const availablePercent =
      stats && stats.totalComputers > 0
        ? Math.round((stats.availableComputers / stats.totalComputers) * 100)
        : 0;
    const bars = stats
      ? [
          ...stats.utilization.byType.map((item) => ({
            label: `${item.name} (${item.occupied} из ${item.total} занято)`,
            value: item.percent,
          })),
          {
            label: `Средняя загрузка (${stats.occupiedComputers} из ${stats.totalComputers} занято)`,
            value: stats.utilization.overallPercent,
          },
        ]
      : [];

    return (
      <Box>
        <PageHeading
          title={title}
          subtitle="Сводные показатели работы компьютерного клуба из базы данных"
          action={
            <Button variant="outlined" startIcon={<Download />} onClick={() => window.print()}>
              Экспорт отчёта
            </Button>
          }
        />
        {statsError && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {statsError}
          </Alert>
        )}
        {statsLoading && !stats && (
          <Alert severity="info" sx={{ mb: 2 }}>
            Загрузка статистики...
          </Alert>
        )}
        {stats && (
          <>
            <Box
              sx={{
                display: "grid",
                gridTemplateColumns: { xs: "1fr", sm: "repeat(2,1fr)", lg: "repeat(4,1fr)" },
                gap: 2,
                mb: 3,
              }}
            >
              <Metric
                label="Компьютеров"
                value={String(stats.totalComputers)}
                note={`Занято: ${stats.occupiedComputers} · Обслуживание: ${stats.maintenanceComputers}`}
              />
              <Metric
                label="Свободно сейчас"
                value={String(stats.availableComputers)}
                note={`${availablePercent}% парка`}
              />
              <Metric
                label="Сессий сегодня"
                value={String(stats.todaySessions)}
                note={`Активных: ${stats.activeSessions} · Всего: ${stats.totalSessions}`}
              />
              <Metric
                label="Выручка сегодня"
                value={`${stats.todayRevenue.toLocaleString("ru-RU")} ₽`}
                note={`Всего: ${stats.totalRevenue.toLocaleString("ru-RU")} ₽`}
              />
            </Box>
            <Card>
              <CardContent>
                <Typography sx={{ fontWeight: 750, mb: 2 }}>Загрузка компьютеров</Typography>
                {bars.map((item) => (
                  <Box key={item.label} sx={{ mb: 2 }}>
                    <Box sx={{ display: "flex", justifyContent: "space-between", mb: 0.75 }}>
                      <Typography sx={{ fontSize: 13 }}>{item.label}</Typography>
                      <Typography sx={{ fontSize: 13, fontWeight: 700 }}>{item.value}%</Typography>
                    </Box>
                    <Box sx={{ height: 10, bgcolor: "#EDF0F7", borderRadius: 5, overflow: "hidden" }}>
                      <Box
                        sx={{
                          height: "100%",
                          width: `${item.value}%`,
                          bgcolor: "primary.main",
                          borderRadius: 5,
                        }}
                      />
                    </Box>
                  </Box>
                ))}
              </CardContent>
            </Card>
          </>
        )}
      </Box>
    );
  }

  if (pathname === "/admin/users") {
    return (
      <Box>
        <PageHeading
          title={title}
          subtitle="Список зарегистрированных пользователей"
          action={
            <Button
              variant="contained"
              startIcon={<Add />}
              onClick={() => alert("Добавление пользователя подключим к API на следующем этапе.")}
            >
              Добавить пользователя
            </Button>
          }
        />
        <TextField
          placeholder="Поиск по имени или email"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          sx={{ mb: 2, width: { xs: "100%", sm: 360 } }}
          slotProps={{
            input: {
              startAdornment: (
                <InputAdornment position="start">
                  <Search fontSize="small" />
                </InputAdornment>
              ),
            },
          }}
        />
        <SimpleTable
          headers={["Пользователь", "Email", "Роль", "Баланс", "Статус", "Действия"]}
          rows={users
            .filter((u) => `${u.name} ${u.email}`.toLowerCase().includes(query.toLowerCase()))
            .map((u) => [
              u.name,
              u.email,
              u.role,
              u.balance,
              <Chip key={`state-${u.id}`} size="small" color="success" label={u.state} />,
              <Button
                key={`open-${u.id}`}
                size="small"
                startIcon={<EditOutlined />}
                onClick={() => alert(`Карточка пользователя: ${u.name}`)}
              >
                Открыть
              </Button>,
            ])}
        />
      </Box>
    );
  }

  if (pathname === "/sessions" || pathname === "/history" || pathname === "/admin/sessions") {
    const isAdminSessions = pathname === "/admin/sessions";
    const isHistory = pathname === "/history";
    const totalHours = sessions.reduce((sum, s) => sum + s.durationHours, 0);
    const totalSpent = sessions.reduce((sum, s) => sum + s.cost, 0);

    const headers = isAdminSessions
      ? ["ID", "Пользователь", "Компьютер", "Начало", "Окончание", "Длительность", "Стоимость", "Статус", "Действия"]
      : isHistory
        ? ["ID", "Компьютер", "Начало", "Окончание", "Длительность", "Стоимость", "Статус"]
        : ["ID", "Компьютер", "Начало", "Окончание", "Длительность", "Стоимость", "Статус", "Действия"];

    const rows = sessions.map((s) => {
      const chip = (
        <Chip
          key={`st-${s.id}`}
          size="small"
          color={s.status === "active" ? "success" : "default"}
          label={s.status === "active" ? "Активна" : "Завершена"}
        />
      );
      const finishBtn =
        s.status === "active" ? (
          <Button
            key={`fin-${s.id}`}
            size="small"
            color="error"
            variant="outlined"
            startIcon={<StopCircleOutlined />}
            disabled={finishingId === s.id}
            onClick={() => void handleFinishSession(s.id)}
          >
            {finishingId === s.id ? "..." : "Завершить"}
          </Button>
        ) : (
          "—"
        );

      const base = [
        `S-${s.id}`,
        ...(isAdminSessions ? [s.user.name ?? s.user.email] : []),
        s.computer.number,
        formatDateTime(s.startedAt),
        formatDateTime(s.finishedAt ?? s.endsAt),
        `${s.durationHours} ч`,
        `${s.cost.toLocaleString("ru-RU")} ₽`,
        chip,
        ...(!isHistory ? [finishBtn] : []),
      ];
      return base;
    });

    return (
      <Box>
        <PageHeading
          title={title}
          subtitle={
            pathname === "/sessions"
              ? "Активные игровые сессии"
              : isHistory
                ? "Завершённые посещения и расходы"
                : "Все сессии пользователей клуба"
          }
          action={
            pathname === "/sessions" ? (
              <Button
                variant="contained"
                startIcon={<ComputerOutlined />}
                onClick={() => navigate("/computers")}
              >
                Забронировать ПК
              </Button>
            ) : undefined
          }
        />
        {isHistory && (
          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: { xs: "1fr", sm: "repeat(3,1fr)" },
              gap: 2,
              mb: 3,
            }}
          >
            <Metric label="Всего посещений" value={String(sessions.length)} note="За всё время" />
            <Metric label="Проведено часов" value={`${totalHours} ч`} note="Суммарно" />
            <Metric
              label="Потрачено"
              value={`${totalSpent.toLocaleString("ru-RU")} ₽`}
              note="По истории из БД"
            />
          </Box>
        )}
        {sessionsError && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {sessionsError}
          </Alert>
        )}
        {sessionsLoading && (
          <Alert severity="info" sx={{ mb: 2 }}>
            Загрузка сессий...
          </Alert>
        )}
        {!sessionsLoading && sessions.length === 0 ? (
          <Alert severity="info">
            {pathname === "/sessions"
              ? "Активных сессий пока нет. Выберите свободный компьютер, чтобы начать."
              : "Сессий пока нет."}
          </Alert>
        ) : (
          <SimpleTable headers={headers} rows={rows} />
        )}
      </Box>
    );
  }

  const isAdminComputers = pathname === "/admin/computers";
  return (
    <Box>
      <PageHeading
        title={title}
        subtitle={
          isAdminComputers
            ? "Просмотр и управление компьютерным парком"
            : balance !== null
              ? `Выберите компьютер для бронирования · Баланс: ${balance.toLocaleString("ru-RU")} ₽`
              : "Выберите компьютер для игровой сессии"
        }
        action={
          isAdminComputers ? (
            <Button
              variant="contained"
              startIcon={<Add />}
              onClick={openCreateComputer}
            >
              Добавить ПК
            </Button>
          ) : (
            <Button variant="outlined" onClick={() => navigate("/profile")}>
              Пополнить баланс
            </Button>
          )
        }
      />
      <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", mb: 2 }}>
        <TextField
          size="small"
          placeholder="Поиск по номеру ПК"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          sx={{ width: { xs: "100%", sm: 240 } }}
          slotProps={{
            input: {
              startAdornment: (
                <InputAdornment position="start">
                  <Search fontSize="small" />
                </InputAdornment>
              ),
            },
          }}
        />
        <TextField
          select
          size="small"
          label="Статус"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          sx={{ minWidth: 160 }}
        >
          <MenuItem value="all">Все статусы</MenuItem>
          <MenuItem value="available">Свободен</MenuItem>
          <MenuItem value="occupied">Занят</MenuItem>
          <MenuItem value="maintenance">Обслуживание</MenuItem>
        </TextField>
        <TextField
          select
          size="small"
          label="Тип ПК"
          value={type}
          onChange={(e) => setType(e.target.value)}
          sx={{ minWidth: 140 }}
        >
          <MenuItem value="all">Все типы</MenuItem>
          <MenuItem value="1">Обычный</MenuItem>
          <MenuItem value="2">VIP</MenuItem>
        </TextField>
        <Button
          variant="outlined"
          startIcon={<FilterList />}
          onClick={() => {
            setQuery("");
            setStatus("all");
            setType("all");
          }}
        >
          Сбросить
        </Button>
      </Box>

      {bookingNotice && (
        <Alert severity="success" sx={{ mb: 2 }} onClose={() => setBookingNotice("")}>
          {bookingNotice}
        </Alert>
      )}
      {computersError && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {computersError}
        </Alert>
      )}
      {computersLoading && (
        <Alert severity="info" sx={{ mb: 2 }}>
          Загрузка компьютеров...
        </Alert>
      )}

      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "1fr", sm: "repeat(2,minmax(0,1fr))", lg: "repeat(3,minmax(0,1fr))" },
          gap: 2,
        }}
      >
        {filteredComputers.map((pc) => (
          <Card key={pc.id} sx={{ p: 2, borderRadius: 2.5 }}>
            <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 1 }}>
              <Box sx={{ display: "flex", gap: 1.5, alignItems: "center" }}>
                <Box
                  sx={{
                    width: 42,
                    height: 42,
                    borderRadius: 2,
                    bgcolor: "#F0F3FA",
                    display: "grid",
                    placeItems: "center",
                    color: "primary.main",
                  }}
                >
                  <ComputerOutlined />
                </Box>
                <Box>
                  <Typography sx={{ fontWeight: 750 }}>{pc.number}</Typography>
                  <Typography sx={{ fontSize: 12, color: "text.secondary" }}>{pc.typeName}</Typography>
                </Box>
              </Box>
              <Chip size="small" color={statusColor[pc.status]} label={statusLabel[pc.status]} />
            </Box>
            <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mt: 2.5 }}>
              <Typography sx={{ fontSize: 14, fontWeight: 700 }}>
                {pc.price} ₽{" "}
                <Typography component="span" sx={{ fontSize: 12, color: "text.secondary" }}>
                  / час
                </Typography>
              </Typography>
              {isAdminComputers ? (
                <Button
                  size="small"
                  startIcon={<EditOutlined />}
                  onClick={() => openEditComputer(pc)}
                >
                  Изменить
                </Button>
              ) : (
                <Button
                  size="small"
                  variant="contained"
                  disabled={pc.status !== "available"}
                  onClick={() =>
                    setSelectedComputer({
                      id: pc.id,
                      number: pc.number,
                      typeName: pc.typeName,
                      price: pc.price,
                    })
                  }
                >
                  Выбрать
                </Button>
              )}
            </Box>
          </Card>
        ))}
      </Box>
      {filteredComputers.length === 0 && !computersLoading && (
        <Alert severity="info" sx={{ mt: 2 }}>
          По выбранным фильтрам компьютеры не найдены.
        </Alert>
      )}

      <BookingDialog
        computer={selectedComputer}
        balance={balance}
        onClose={() => setSelectedComputer(null)}
        onBooked={({ session, balance: nextBalance }) => {
          setBalance(nextBalance);
          setComputers((prev) =>
            prev.map((pc) => (pc.id === session.computerId ? { ...pc, status: "occupied" } : pc))
          );
          setBookingNotice(
            `Компьютер ${session.computer.number} забронирован на ${session.durationHours} ч (${session.cost} ₽).`
          );
        }}
      />

      <Dialog open={editorOpen} onClose={() => !editorBusy && setEditorOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 750 }}>
          {editingPcId === null ? "Добавить компьютер" : "Изменить компьютер"}
        </DialogTitle>
        <DialogContent sx={{ display: "grid", gap: 2, pt: "8px !important" }}>
          <TextField
            label="Номер ПК"
            value={pcNumber}
            onChange={(e) => {
              setPcNumber(e.target.value);
              setEditorError("");
            }}
            placeholder="PC16"
            required
            fullWidth
          />
          <TextField
            select
            label="Тип ПК"
            value={pcTypeId}
            onChange={(e) => setPcTypeId(Number(e.target.value))}
            fullWidth
          >
            {(computerTypes.length > 0
              ? computerTypes
              : [
                  { id: 1, name: "Обычный", pricePerHour: 100 },
                  { id: 2, name: "VIP", pricePerHour: 180 },
                ]
            ).map((t) => (
              <MenuItem key={t.id} value={t.id}>
                {t.name} ({t.pricePerHour} ₽/ч)
              </MenuItem>
            ))}
          </TextField>
          <TextField
            select
            label="Статус"
            value={pcStatus}
            onChange={(e) => setPcStatus(e.target.value as ComputerStatus)}
            fullWidth
          >
            <MenuItem value="available">Свободен</MenuItem>
            <MenuItem value="occupied">Занят</MenuItem>
            <MenuItem value="maintenance">Обслуживание</MenuItem>
          </TextField>
          {editorError && <Alert severity="error">{editorError}</Alert>}
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5 }}>
          <Button onClick={() => setEditorOpen(false)} disabled={editorBusy}>
            Отмена
          </Button>
          <Button variant="contained" onClick={() => void handleSaveComputer()} disabled={editorBusy}>
            {editorBusy ? "Сохраняем..." : editingPcId === null ? "Добавить" : "Сохранить"}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
