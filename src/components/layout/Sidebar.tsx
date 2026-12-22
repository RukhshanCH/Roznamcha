import { useAtom, useAtomValue } from 'jotai';
import { Link, useLocation, useNavigate } from '@/router';
import {
  BookOpen, ReceiptText, LayoutDashboard, Users, MinusCircle,
  CloudUpload, Wallet, Trash, Settings, Building2, LogOut, X,
  Sun, Moon, PanelRightClose, PanelRightOpen,
} from 'lucide-react';
import { sidebarCollapsedAtom, userAtom } from '@/store/atoms';
import { useEffect, useRef, useState } from 'react';
import { useSetting } from '@/hooks/useSetting';
import { signOutUser } from '@/hooks/useAuth';
import Logo from '../../assets/Logo.webp';
import { applyTheme, getStoredTheme, type ThemeMode } from '@/lib/theme';

const menuItems = [
  { icon: LayoutDashboard, label: 'ڈیش بورڈ', path: '/dashboard' },
  { icon: ReceiptText, label: 'انوائس', path: '/invoice' },
  { icon: BookOpen, label: 'روزنامچہ رجسٹر', path: '/roznamcha' },
  { icon: MinusCircle, label: 'اخراجات', path: '/expenses' },
  { icon: Wallet, label: 'بقیہ جات', path: '/remainings' },
  { icon: Users, label: 'گاہک (کسٹمرز)', path: '/customers' },
  { icon: Trash, label: 'ری سائیکل بن', path: '/recycle' },
  { icon: CloudUpload, label: 'بیک اپ', path: '/backup' },
  { icon: Settings, label: 'ترتیبات', path: '/settings' },
];


export default function Sidebar() {
  const [collapsed, setCollapsed] = useAtom(sidebarCollapsedAtom);
  const user = useAtomValue(userAtom);
  const [theme, setTheme] = useState<ThemeMode>(() => getStoredTheme());
  /* Item 75: stay in step with the Settings appearance
     control — it already observes data-theme; the sidebar
     pill did not, so changing theme in Settings left this
     pill showing the old state. */
  useEffect(() => {
    const observer = new MutationObserver(() => {
      setTheme(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });
    return () => observer.disconnect();
  }, []);
  const chooseTheme = (mode: ThemeMode) => {
    /* In the collapsed rail only the active half of the pill is
       visible, so a tap there flips to the other mode instead of
       re-choosing the one already showing. */
    const next = collapsed ? (theme === "light" ? "dark" : "light") : mode;
    setTheme(next);
    applyTheme(next);
  };
  const [companyName] = useSetting("companyName", "Company Name");
  const [profilePic] = useSetting<string | null>("profilePic", null);
  const [signOutError, setSignOutError] = useState('');
  const [showSignOutConfirm, setShowSignOutConfirm] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    if (!showSignOutConfirm) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowSignOutConfirm(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [showSignOutConfirm]);

  const handleSignOut = async () => {
    setSignOutError('');
    try {
      await signOutUser();
    } catch (error) {
      setSignOutError(error instanceof Error ? error.message : 'Could not sign out.');
    }
  };
  const location = useLocation();
  const navigate = useNavigate();
  const sidebarRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const el = sidebarRef.current;
    if (!el) return;

    // Only set inert on mobile where the sidebar slides fully off-screen.
    // On desktop the collapsed sidebar is still visible (narrow strip),
    // and setting inert there blocks mouse events on the main content.
    if (collapsed && window.innerWidth <= 768) {
      el.setAttribute("inert", "true");
    } else {
      el.removeAttribute("inert");
    }
  }, [collapsed]);

  useEffect(() => {
    const mediaQuery = window.matchMedia("(max-width: 767px)");

    const updateSidebar = () => {
      setCollapsed(mediaQuery.matches);
    };

    updateSidebar();

    mediaQuery.addEventListener("change", updateSidebar);

    return () => {
      mediaQuery.removeEventListener("change", updateSidebar);
    };
  }, [setCollapsed]);

  /* ── Desktop resize handling (unchanged logic, cleaned up) ── */
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const el = sidebarRef.current;
    if (!el) return;

    const onResize = () => {
      if (window.innerWidth > 768) {
        el.classList.remove('closed', 'open');
        el.removeAttribute('inert');
      }
    };

    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  /* ── Single handler: navigate + close on mobile ── */
  const handleNav = (path: string) => {
    navigate(path);
    if (window.innerWidth <= 768) {
      const el = sidebarRef.current;
      if (el) {
        setCollapsed(true);
      }
    }
  };

  return (
    <aside ref={sidebarRef} className={`sidebar ${collapsed ? 'collapsed' : ''}`}>
      {/* ChatGPT-style toggle (item 67): the panel icon lives in
          the sidebar, not the header. Expanded: logo + name with
          the close icon at the far end. Collapsed rail: the site
          logo shows, and hovering it swaps to the open icon. */}
      <div className="sidebar-logo">
        {collapsed ? (
          <button
            type="button"
            className="sidebar-brand-toggle"
            onClick={() => setCollapsed(false)}
            aria-label="Open sidebar"
            title="Open sidebar"
          >
            <img src={Logo} alt="" className="sidebar-logo-img" />
            <PanelRightOpen className="sidebar-brand-open-icon" size={22} aria-hidden="true" />
          </button>
        ) : (
          <>
            <img src={Logo} alt="Roznamcha" className="sidebar-logo-img" />
            <div className="sidebar-logo-text">
              <div className="sidebar-logo-title">روزنامچہ</div>
              <div className="sidebar-logo-subtitle">حساب کتاب سسٹم</div>
            </div>
            <button
              type="button"
              className="sidebar-toggle-btn"
              onClick={() => setCollapsed(true)}
              aria-label="Close sidebar"
              title="Close sidebar"
            >
              <PanelRightClose size={20} aria-hidden="true" />
            </button>
          </>
        )}
      </div>

      <ul className="sidebar-menu">
        {menuItems.map((item) => {
          const Icon = item.icon;
          const isActive = location.pathname === item.path;
          return (
            <li key={item.path}>
              <a
                className={`menu-item ${isActive ? 'active' : ''}`}
                onClick={(e) => {
                  e.preventDefault();
                  handleNav(item.path);
                }}
                href={item.path}
              >
                <Icon className="menu-item-icon" />
                <span className="menu-item-label">{item.label}</span>
                <span className="tooltip">{item.label}</span>
              </a>
            </li>
          );
        })}
      </ul>

      <div className="sidebar-footer">
        <div className="sidebar-signout-row">
          <button
            type="button"
            className="sidebar-signout"
            onClick={() => setShowSignOutConfirm(true)}
            aria-label={`Sign out${user?.email ? ` ${user.email}` : ''}`}
            title={signOutError || 'Sign out'}
          >
            <LogOut size={16} />
          </button>
          <div className="theme-toggle" role="group" aria-label="Theme">
            <button
              type="button"
              className={theme === "light" ? "active" : ""}
              onClick={() => chooseTheme("light")}
              aria-label="Light theme"
              aria-pressed={theme === "light"}
            >
              <Sun size={15} />
            </button>
            <button
              type="button"
              className={theme === "dark" ? "active" : ""}
              onClick={() => chooseTheme("dark")}
              aria-label="Dark theme"
              aria-pressed={theme === "dark"}
            >
              <Moon size={15} />
            </button>
          </div>
        </div>
        <Link to="/settings" className="sidebar-company" aria-label="Company settings">
          {profilePic ? (
            <img src={profilePic} alt="Company" className="sidebar-company-avatar" />
          ) : (
            <span className="sidebar-company-avatar sidebar-company-icon" aria-hidden="true">
              <Building2 size={18} />
            </span>
          )}
          <span className="sidebar-company-name">{companyName}</span>
        </Link>
      </div>

      {showSignOutConfirm && (
        <div
          className="modal-overlay"
          onPointerDown={(e) => {
            if (e.target === e.currentTarget) setShowSignOutConfirm(false);
          }}
        >
          <div
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-label="Confirm sign out"
            onClick={(e) => e.stopPropagation()}
          >
            <button type="button" className="modal-close-x" onClick={() => setShowSignOutConfirm(false)} aria-label="Close">
              <X size={18} />
            </button>
            <div className="confirm-badge"><LogOut /></div>
            <h4>سائن آؤٹ</h4>
            <p>کیا آپ واقعی سائن آؤٹ کرنا چاہتے ہیں؟</p>
            <div className="modal-actions">
              <button type="button" className="btn cancel-btn" disabled={signingOut} onClick={() => setShowSignOutConfirm(false)}>
                <span className="urdu-btn-text">منسوخ</span>
              </button>
              <button
                type="button"
                className="btn danger-btn"
                autoFocus
                disabled={signingOut}
                data-loading={signingOut || undefined}
                onClick={async () => {
                  if (signingOut) return;
                  setSigningOut(true);
                  await handleSignOut();
                  setSigningOut(false);
                  setShowSignOutConfirm(false);
                }}
              >
                <LogOut size={16} /> <span className="urdu-btn-text">سائن آؤٹ</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}