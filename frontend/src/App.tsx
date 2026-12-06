import { createContext, useContext, useEffect, useState } from "react";
import { BrowserRouter, Navigate, NavLink, Route, Routes, useNavigate } from "react-router-dom";
import { api, type User } from "./api";
import { lang, setLang, tr } from "./i18n";
import LoginPage from "./pages/LoginPage";
import DashboardPage from "./pages/DashboardPage";
import CapturePage from "./pages/CapturePage";
import StudentsPage from "./pages/StudentsPage";
import StudentPage from "./pages/StudentPage";
import ClassesPage from "./pages/ClassesPage";
import ClassPage from "./pages/ClassPage";
import WorkPage from "./pages/WorkPage";
import PortfolioPage from "./pages/PortfolioPage";
import CollectionPage from "./pages/CollectionPage";
import LabPage from "./pages/LabPage";
import ThemePage from "./pages/ThemePage";
import SalonsPage from "./pages/SalonsPage";
import SalonPage from "./pages/SalonPage";
import SharedPage from "./pages/SharedPage";

const UserContext = createContext<{ user: User | null; setUser: (u: User | null) => void }>({
  user: null, setUser: () => {},
});
export const useUser = () => useContext(UserContext);

const NAV = [
  { to: "/", label: "首页", icon: "⌂", end: true },
  { to: "/students", label: "学生", icon: "☺" },
  { to: "/capture", label: "本节课", icon: "📷", capture: true },
  { to: "/classes", label: "班级", icon: "▦" },
  { to: "/portfolio", label: "作品集", icon: "▣" },
  { to: "/salons", label: "沙龙", icon: "★" },
  { to: "/lab", label: "灵感实验室", icon: "✦" },
];
// The phone tab bar has room for five.
const TABS = ["/", "/students", "/capture", "/classes", "/lab"];

function LangSwitch() {
  return (
    <button className="lang-switch" onClick={() => setLang(lang === "zh" ? "en" : "zh")}>
      {lang === "zh" ? "English" : "中文"}
    </button>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  const { user, setUser } = useUser();
  const navigate = useNavigate();
  const logout = async () => {
    await api.post("/api/auth/logout");
    setUser(null);
    navigate("/");
  };
  return (
    <div className="shell">
      <header className="topbar">
        <div className="topbar-inner">
          <NavLink to="/" className="brand"><span className="brand-dot" />ArtStudio</NavLink>
          <nav className="nav">
            {NAV.map((n) => <NavLink key={n.to} to={n.to} end={n.end}>{tr(n.label)}</NavLink>)}
          </nav>
          <div className="topbar-right">
            <span className="user-name">{user?.name}</span>
            <LangSwitch />
            <button className="btn sm ghost" onClick={logout}>{tr("退出")}</button>
          </div>
        </div>
      </header>
      <main className="main">{children}</main>
      <nav className="tabbar">
        {NAV.filter((n) => TABS.includes(n.to)).map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end} className={n.capture ? "tab-capture" : ""}>
            <span className="tab-icon">{n.icon}</span>
            <span>{tr(n.label)}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    api.get<{ user: User | null }>("/api/auth/me").then((d) => setUser(d.user)).finally(() => setReady(true));
  }, []);
  if (!ready) return null;
  return (
    <UserContext.Provider value={{ user, setUser }}>
      <BrowserRouter>
        <Routes>
          <Route path="/s/:token" element={<SharedPage />} />
          {!user ? (
            <Route path="*" element={<LoginPage langSwitch={<LangSwitch />} />} />
          ) : (
            <Route path="*" element={
              <Shell>
                <Routes>
                  <Route path="/" element={<DashboardPage />} />
                  <Route path="/capture" element={<CapturePage />} />
                  <Route path="/capture/:lessonId" element={<CapturePage />} />
                  <Route path="/students" element={<StudentsPage />} />
                  <Route path="/students/:id" element={<StudentPage />} />
                  <Route path="/classes" element={<ClassesPage />} />
                  <Route path="/classes/:id" element={<ClassPage />} />
                  <Route path="/works/:id" element={<WorkPage />} />
                  <Route path="/portfolio" element={<PortfolioPage />} />
                  <Route path="/portfolio/:id" element={<CollectionPage />} />
                  <Route path="/lab" element={<LabPage />} />
                  <Route path="/lab/themes/:id" element={<ThemePage />} />
                  <Route path="/salons" element={<SalonsPage />} />
                  <Route path="/salons/:id" element={<SalonPage />} />
                  <Route path="*" element={<Navigate to="/" replace />} />
                </Routes>
              </Shell>
            } />
          )}
        </Routes>
      </BrowserRouter>
    </UserContext.Provider>
  );
}
