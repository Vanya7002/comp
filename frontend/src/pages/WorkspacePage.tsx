import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Add, Search, Download, FilterList, ComputerOutlined, AccountCircleOutlined, EditOutlined, CheckCircleOutlined } from "@mui/icons-material";
import { Alert, Box, Button, Card, CardContent, Chip, InputAdornment, MenuItem, Paper, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, Typography } from "@mui/material";
import { useAuth } from "../context/auth";
import { fetchComputers, type ComputerDto } from "../api/computerAPI";
import { fetchComputerTypes } from "../api/computerTypes";

type ComputerStatus = "available" | "occupied" | "maintenance";
const statusLabel: Record<ComputerStatus, string> = { available: "Свободен", occupied: "Занят", maintenance: "Обслуживание" };
const statusColor: Record<ComputerStatus, "success" | "error" | "warning"> = { available: "success", occupied: "error", maintenance: "warning" };
const users = [
  { id: 1, name: "Иван Петров", email: "ivan@example.com", role: "Клиент", balance: "1 500 ₽", state: "Активен" },
  { id: 2, name: "Анна Смирнова", email: "anna@example.com", role: "Клиент", balance: "850 ₽", state: "Активен" },
  { id: 3, name: "Дмитрий Козлов", email: "dmitry@example.com", role: "Клиент", balance: "320 ₽", state: "Активен" },
  { id: 4, name: "Администратор", email: "admin@club.local", role: "Администратор", balance: "—", state: "Активен" },
];
const sessions = [
  { id: "S-105", user: "Иван Петров", pc: "PC05", start: "Сегодня, 13:00", end: "Сегодня, 15:00", duration: "2 ч", cost: "200 ₽", state: "Активна" },
  { id: "S-104", user: "Анна Смирнова", pc: "PC02", start: "Сегодня, 12:15", end: "Сегодня, 14:15", duration: "2 ч", cost: "200 ₽", state: "Завершена" },
  { id: "S-103", user: "Дмитрий Козлов", pc: "PC12", start: "Сегодня, 11:00", end: "Сегодня, 13:00", duration: "2 ч", cost: "360 ₽", state: "Завершена" },
  { id: "S-102", user: "Иван Петров", pc: "PC03", start: "Вчера, 18:30", end: "Вчера, 20:00", duration: "1,5 ч", cost: "270 ₽", state: "Завершена" },
  { id: "S-101", user: "Анна Смирнова", pc: "PC01", start: "Вчера, 15:00", end: "Вчера, 17:00", duration: "2 ч", cost: "200 ₽", state: "Завершена" },
];
const titleByPath: Record<string, string> = {
  "/computers": "Компьютеры", "/sessions": "Сессии", "/history": "История посещений", "/profile": "Мой профиль",
  "/admin/computers": "Управление компьютерами", "/admin/users": "Пользователи", "/admin/sessions": "Управление сессиями",
  "/admin/statistics": "Статистика клуба", "/settings": "Настройки",
};
function PageHeading({ title, subtitle, action }: { title: string; subtitle: string; action?: ReactNode }) {
  return <Box sx={{ display: "flex", alignItems: { xs: "flex-start", sm: "center" }, justifyContent: "space-between", flexDirection: { xs: "column", sm: "row" }, gap: 1.5, mb: 3 }}><Box><Typography component="h1" sx={{ fontSize: { xs: 24, md: 28 }, fontWeight: 750 }}>{title}</Typography><Typography sx={{ mt: 0.5, color: "text.secondary", fontSize: 14 }}>{subtitle}</Typography></Box>{action}</Box>;
}
function Metric({ label, value, note }: { label: string; value: string; note: string }) {
  return <Card><CardContent><Typography color="text.secondary" sx={{ fontSize: 13 }}>{label}</Typography><Typography sx={{ fontSize: 27, fontWeight: 750, mt: 1 }}>{value}</Typography><Typography sx={{ fontSize: 12, color: "text.secondary", mt: 0.5 }}>{note}</Typography></CardContent></Card>;
}
function SimpleTable({ headers, rows }: { headers: string[]; rows: (string | ReactNode)[][] }) {
  return <TableContainer component={Paper} sx={{ border: "1px solid", borderColor: "divider", borderRadius: 2, boxShadow: "none" }}><Table size="medium"><TableHead><TableRow sx={{ bgcolor: "#F8F9FC" }}>{headers.map((header) => <TableCell key={header} sx={{ fontSize: 12, fontWeight: 700, color: "text.secondary", whiteSpace: "nowrap" }}>{header}</TableCell>)}</TableRow></TableHead><TableBody>{rows.map((row, i) => <TableRow key={i} hover>{row.map((cell, j) => <TableCell key={j} sx={{ fontSize: 13, whiteSpace: "nowrap" }}>{cell}</TableCell>)}</TableRow>)}</TableBody></Table></TableContainer>;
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
  const [computers, setComputers] = useState<ComputerDto[]>([]);
  const [computerPrices, setComputerPrices] = useState<Record<number, number>>({});
  const [computerTypeNames, setComputerTypeNames] = useState<Record<number, string>>({});
  const [computersLoading, setComputersLoading] = useState(false);
  const [computersError, setComputersError] = useState("");

  useEffect(() => {
    if (pathname !== "/computers" && pathname !== "/admin/computers") return;
    let active = true;
    setComputersLoading(true);
    setComputersError("");
    Promise.all([fetchComputers(), fetchComputerTypes()])
      .then(([computerResponse, typeResponse]) => {
        if (!active) return;
        setComputers(computerResponse.items);
        setComputerPrices(Object.fromEntries(typeResponse.items.map((item) => [item.id, item.pricePerHour])));
        setComputerTypeNames(Object.fromEntries(typeResponse.items.map((item) => [item.id, item.name])));
      })
      .catch(() => {
        if (active) setComputersError("Не удалось загрузить компьютеры с сервера.");
      })
      .finally(() => { if (active) setComputersLoading(false); });
    return () => { active = false; };
  }, [pathname]);

  const filteredComputers = useMemo(
    () => computers
      .filter((pc) => pc.number.toLowerCase().includes(query.toLowerCase()) &&
        (status === "all" || pc.status === status) &&
        (type === "all" || String(pc.typeId) === type))
      .map((pc) => ({
        ...pc,
        typeName: computerTypeNames[pc.typeId] ?? "Неизвестный тип",
        price: computerPrices[pc.typeId] ?? 0,
      })),
    [computers, query, status, type, computerPrices, computerTypeNames],
  );

  if (pathname === "/profile") return <Box sx={{ maxWidth: 900, mx: "auto" }}><PageHeading title={title} subtitle="Информация вашей учётной записи и баланс" /><Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "300px 1fr" }, gap: 2.5 }}><Card><CardContent sx={{ textAlign: "center", p: 3 }}><Box sx={{ mx: "auto", width: 76, height: 76, borderRadius: "50%", display: "grid", placeItems: "center", bgcolor: "primary.light", color: "primary.main", mb: 1.5 }}><AccountCircleOutlined sx={{ fontSize: 38 }} /></Box><Typography sx={{ fontWeight: 750, fontSize: 18 }}>{name}</Typography><Typography color="text.secondary" sx={{ fontSize: 13, mt: 0.5 }}>{email}</Typography><Chip label="Клиент клуба" color="primary" variant="outlined" sx={{ mt: 2 }} /><Box sx={{ mt: 3, p: 2, bgcolor: "#F7F8FC", borderRadius: 2 }}><Typography color="text.secondary" sx={{ fontSize: 12 }}>Текущий баланс</Typography><Typography sx={{ fontSize: 27, fontWeight: 750, mt: 0.5 }}>1 500 ₽</Typography><Button fullWidth variant="contained" sx={{ mt: 1.5 }} onClick={() => setSaved(true)}>Пополнить баланс</Button></Box>{saved && <Alert severity="info" sx={{ mt: 2, textAlign: "left" }}>Пополнение будет доступно после подключения backend.</Alert>}</CardContent></Card><Card><CardContent sx={{ p: 3 }}><Typography sx={{ fontWeight: 750, fontSize: 17, mb: 2 }}>Личные данные</Typography><Box component="form" onSubmit={(e) => { e.preventDefault(); update({ name }); setSaved(true); }} sx={{ display: "grid", gap: 2 }}><TextField label="ФИО" value={name} onChange={(e) => setName(e.target.value)} required fullWidth /><TextField label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required fullWidth /><TextField label="Телефон" defaultValue="+7 (900) 123-45-67" fullWidth /><Button type="submit" variant="contained" sx={{ justifySelf: "start" }} startIcon={<CheckCircleOutlined />}>Сохранить изменения</Button>{saved && <Alert severity="success">Изменения сохранены в текущем интерфейсе.</Alert>}</Box></CardContent></Card></Box></Box>;

  if (pathname === "/settings") return <Box sx={{ maxWidth: 900 }}><PageHeading title={title} subtitle="Настройте отображение и уведомления" /><Card><CardContent sx={{ display: "grid", gap: 2.5 }}><Typography sx={{ fontWeight: 750 }}>Уведомления</Typography>{["Уведомления о начале и завершении сессии", "Сообщения об акциях клуба", "Получать уведомления о низком балансе"].map((label, i) => <Box key={label} sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 2, pb: 2, borderBottom: i < 2 ? "1px solid #E5E7EB" : 0 }}><Typography sx={{ fontSize: 14 }}>{label}</Typography><Chip label={i === 1 ? "Выключено" : "Включено"} color={i === 1 ? "default" : "success"} variant="outlined" /></Box>)}<Alert severity="info">Настройки пока сохраняются только в интерфейсе. Синхронизация появится после подключения сервера.</Alert></CardContent></Card></Box>;

  if (pathname === "/admin/statistics") return <Box><PageHeading title={title} subtitle="Сводные показатели работы компьютерного клуба" action={<Button variant="outlined" startIcon={<Download />} onClick={() => window.print()}>Экспорт отчёта</Button>} /><Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(2,1fr)", lg: "repeat(4,1fr)" }, gap: 2, mb: 3 }}><Metric label="Компьютеров" value="15" note="Всего в клубе" /><Metric label="Свободно сейчас" value="9" note="60% парка" /><Metric label="Сессий сегодня" value="28" note="+12% к прошлой неделе" /><Metric label="Выручка сегодня" value="8 420 ₽" note="Демо-данные" /></Box><Card><CardContent><Typography sx={{ fontWeight: 750, mb: 2 }}>Загрузка компьютеров</Typography>{[{ label: "Обычные ПК", value: 68 }, { label: "VIP-компьютеры", value: 42 }, { label: "Средняя загрузка", value: 57 }].map((item) => <Box key={item.label} sx={{ mb: 2 }}><Box sx={{ display: "flex", justifyContent: "space-between", mb: 0.75 }}><Typography sx={{ fontSize: 13 }}>{item.label}</Typography><Typography sx={{ fontSize: 13, fontWeight: 700 }}>{item.value}%</Typography></Box><Box sx={{ height: 10, bgcolor: "#EDF0F7", borderRadius: 5, overflow: "hidden" }}><Box sx={{ height: "100%", width: `${item.value}%`, bgcolor: "primary.main", borderRadius: 5 }} /></Box></Box>)}</CardContent></Card></Box>;

  if (pathname === "/admin/users") return <Box><PageHeading title={title} subtitle="Список зарегистрированных пользователей" action={<Button variant="contained" startIcon={<Add />} onClick={() => alert("Добавление пользователя подключим к API на следующем этапе.")}>Добавить пользователя</Button>} /><TextField placeholder="Поиск по имени или email" value={query} onChange={(e) => setQuery(e.target.value)} sx={{ mb: 2, width: { xs: "100%", sm: 360 } }} slotProps={{ input: { startAdornment: <InputAdornment position="start"><Search fontSize="small" /></InputAdornment> }}} /><SimpleTable headers={["Пользователь", "Email", "Роль", "Баланс", "Статус", "Действия"]} rows={users.filter((u) => `${u.name} ${u.email}`.toLowerCase().includes(query.toLowerCase())).map((u) => [u.name, u.email, u.role, u.balance, <Chip size="small" color="success" label={u.state} />, <Button size="small" startIcon={<EditOutlined />} onClick={() => alert(`Карточка пользователя: ${u.name}`)}>Открыть</Button>])} /></Box>;

  if (pathname === "/sessions" || pathname === "/history" || pathname === "/admin/sessions") {
    const rows = sessions.filter((s) => pathname === "/sessions" || pathname === "/history" ? pathname === "/sessions" ? s.state === "Активна" : s.state === "Завершена" : true);
    return <Box><PageHeading title={title} subtitle={pathname === "/sessions" ? "Активные игровые сессии" : pathname === "/history" ? "Завершённые посещения и расходы" : "Все сессии пользователей клуба"} action={pathname === "/sessions" ? <Button variant="contained" startIcon={<ComputerOutlined />} onClick={() => navigate("/computers")}>Начать сессию</Button> : undefined} />{pathname === "/history" && <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(3,1fr)" }, gap: 2, mb: 3 }}><Metric label="Всего посещений" value="24" note="За всё время" /><Metric label="Проведено часов" value="24,5 ч" note="Суммарно" /><Metric label="Потрачено" value="3 680 ₽" note="История демо-пользователя" /></Box>}<SimpleTable headers={pathname === "/admin/sessions" ? ["ID", "Пользователь", "Компьютер", "Начало", "Окончание", "Длительность", "Стоимость", "Статус"] : ["ID", "Компьютер", "Начало", "Окончание", "Длительность", "Стоимость", "Статус"]} rows={rows.map((s) => pathname === "/admin/sessions" ? [s.id, s.user, s.pc, s.start, s.end, s.duration, s.cost, <Chip size="small" color={s.state === "Активна" ? "success" : "default"} label={s.state} />] : [s.id, s.pc, s.start, s.end, s.duration, s.cost, <Chip size="small" color={s.state === "Активна" ? "success" : "default"} label={s.state} />])} /></Box>;
  }

  const isAdminComputers = pathname === "/admin/computers";
  return <Box><PageHeading title={title} subtitle={isAdminComputers ? "Просмотр и управление компьютерным парком" : "Выберите компьютер для игровой сессии"} action={isAdminComputers ? <Button variant="contained" startIcon={<Add />} onClick={() => alert("Добавление компьютера подключим к backend позже.")}>Добавить ПК</Button> : undefined} /><Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", mb: 2 }}><TextField size="small" placeholder="Поиск по номеру ПК" value={query} onChange={(e) => setQuery(e.target.value)} sx={{ width: { xs: "100%", sm: 240 } }} slotProps={{ input: { startAdornment: <InputAdornment position="start"><Search fontSize="small" /></InputAdornment> }}} /><TextField select size="small" label="Статус" value={status} onChange={(e) => setStatus(e.target.value)} sx={{ minWidth: 160 }}><MenuItem value="all">Все статусы</MenuItem><MenuItem value="available">Свободен</MenuItem><MenuItem value="occupied">Занят</MenuItem><MenuItem value="maintenance">Обслуживание</MenuItem></TextField><TextField select size="small" label="Тип ПК" value={type} onChange={(e) => setType(e.target.value)} sx={{ minWidth: 140 }}><MenuItem value="all">Все типы</MenuItem><MenuItem value="1">Обычный</MenuItem><MenuItem value="2">VIP</MenuItem></TextField><Button variant="outlined" startIcon={<FilterList />} onClick={() => { setQuery(""); setStatus("all"); setType("all"); }}>Сбросить</Button></Box>{computersError && <Alert severity="error" sx={{ mb: 2 }}>{computersError}</Alert>}{computersLoading && <Alert severity="info" sx={{ mb: 2 }}>Загрузка компьютеров...</Alert>}<Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(2,minmax(0,1fr))", lg: "repeat(3,minmax(0,1fr))" }, gap: 2 }}>{filteredComputers.map((pc) => <Card key={pc.id} sx={{ p: 2, borderRadius: 2.5 }}><Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 1 }}><Box sx={{ display: "flex", gap: 1.5, alignItems: "center" }}><Box sx={{ width: 42, height: 42, borderRadius: 2, bgcolor: "#F0F3FA", display: "grid", placeItems: "center", color: "primary.main" }}><ComputerOutlined /></Box><Box><Typography sx={{ fontWeight: 750 }}>{pc.number}</Typography><Typography sx={{ fontSize: 12, color: "text.secondary" }}>{pc.typeName}</Typography></Box></Box><Chip size="small" color={statusColor[pc.status]} label={statusLabel[pc.status]} /></Box><Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mt: 2.5 }}><Typography sx={{ fontSize: 14, fontWeight: 700 }}>{pc.price} ₽ <Typography component="span" sx={{ fontSize: 12, color: "text.secondary" }}>/ час</Typography></Typography>{isAdminComputers ? <Button size="small" startIcon={<EditOutlined />} onClick={() => alert(`Настройки ${pc.number} появятся после подключения backend.`)}>Изменить</Button> : <Button size="small" variant="contained" disabled={pc.status !== "available"} onClick={() => alert(`Выбран ${pc.number}. Запуск сессии подключим к backend.`)}>Выбрать</Button>}</Box></Card>)}</Box>{filteredComputers.length === 0 && <Alert severity="info" sx={{ mt: 2 }}>По выбранным фильтрам компьютеры не найдены.</Alert>}</Box>;
}
