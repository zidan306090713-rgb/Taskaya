import type { LucideIcon } from 'lucide-react';
import {
  Ban, Banknote, CalendarDays, CircleArrowDown, CircleArrowUp, CircleCheckBig, Circle, ClipboardList, Clock, FileText,
  Hourglass, Image as ImageIcon, Inbox, Info, LoaderCircle, LogOut, MapPin, Moon, PackageCheck, Pencil, Phone, Receipt,
  RefreshCw, Save, Send, ShieldCheck, Sparkles, Star, Store, Sun, Tag, TriangleAlert, Truck, User, Wallet, WashingMachine, X,
  ArrowLeftRight, Map as MapIcon, Upload, Ruler, LayoutDashboard, Search, SquareKanban, List, ChevronLeft, Calculator,
  Bell, TrendingUp, Copy, MessageCircle, Power, Zap, ArrowLeft, Check, Keyboard, Smartphone, Lock, Eye, EyeOff, ArrowRight,
} from 'lucide-react';

// نفس طريقة لوحة الأدمن: إيموجي → أيقونة خطية بسيطة (بتاخد لون النص اللي حواليها)
const MAP: Record<string, LucideIcon> = {
  '📋': ClipboardList, '💰': Wallet, '🏪': Store, '👤': User, '📞': Phone, '📍': MapPin, '📅': CalendarDays,
  '🕒': Clock, '⏳': Hourglass, '🏷': Tag, '📨': Send, '✅': CircleCheckBig, '🚫': Ban, '✕': X, '🔄': RefreshCw,
  '🌙': Moon, '☀': Sun, '🚪': LogOut, '📝': FileText, '🖼': ImageIcon, '💾': Save, '✏': Pencil, '⭐': Star,
  '🛡': ShieldCheck, '⚠': TriangleAlert, 'ℹ': Info, '📥': Inbox, '🧺': WashingMachine, '🚚': Truck, '📦': PackageCheck,
  '✨': Sparkles, '🧾': Receipt, '💵': Banknote, '⬆': CircleArrowUp, '⬇': CircleArrowDown, '⇄': ArrowLeftRight,
  '⌛': LoaderCircle, '🗺': MapIcon, '📤': Upload, '📏': Ruler, '🏠': LayoutDashboard, '🔍': Search, '🗂': SquareKanban,
  '☰': List, '‹': ChevronLeft, '🧮': Calculator, '🔔': Bell, '📈': TrendingUp, '📄': Copy, '💬': MessageCircle, '⏻': Power,
  '⚡': Zap, '←': ArrowLeft, '✓': Check, '⌨': Keyboard, '📱': Smartphone,
  '🔒': Lock, '👁': Eye, '🙈': EyeOff, '→': ArrowRight,
};

export function Ico({ e, size = '1.15em', className = '' }: { e: string; size?: number | string; className?: string }) {
  const C = MAP[e.replace(/️/g, '').trim()] ?? Circle;
  return <C size={size} strokeWidth={1.75} className={`ico ${className}`.trim()} aria-hidden="true" />;
}
