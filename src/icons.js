import {createElement,BookOpen,Armchair,SlidersHorizontal,NotebookPen,CalendarDays,ScanEye,ChevronDown,Maximize,Minimize,MapPin,Hand,Sparkles,PersonStanding,Settings2,Play,Pause,Square,PencilLine,ArrowUpRight,Disc3,SkipBack,SkipForward,Volume2,FolderPlus,Headphones,Download,X,CloudRain,Wind,CloudLightning,Waves,Bird,Music2,Trash2,AudioLines,BookMarked,Coffee,Video,VideoOff,LayoutTemplate,Undo2,RotateCcw,RotateCw,ZoomOut,ZoomIn,Save,Clock3} from 'lucide';
import {Circle, CircleCheck, RefreshCw, BookmarkCheck, BookAlert, MoonStar, Sun, Mic, MicOff, Plus, ShieldCheck, UserRound, LogOut, ClipboardCheck, Search, Ban, Check, TriangleAlert, PictureInPicture2} from 'lucide';
const icons={BookOpen,Armchair,SlidersHorizontal,NotebookPen,CalendarDays,ScanEye,ChevronDown,Maximize,Minimize,MapPin,Hand,Sparkles,PersonStanding,Settings2,Play,Pause,Square,PencilLine,ArrowUpRight,Disc3,SkipBack,SkipForward,Volume2,FolderPlus,Headphones,Download,X,CloudRain,Wind,CloudLightning,Waves,Bird,Music2,Trash2,AudioLines,BookMarked,Coffee,Video,VideoOff,LayoutTemplate,Undo2,RotateCcw,RotateCw,ZoomOut,ZoomIn,Save,Clock3,Circle,CircleCheck};
export function icon(name){
  const key=name.split('-').map(w=>w[0].toUpperCase()+w.slice(1)).join('');
  return createElement(icons[key],{'aria-hidden':'true','focusable':'false'});
}
Object.assign(icons,{RefreshCw,BookmarkCheck,BookAlert,MoonStar,Sun,Mic,MicOff,Plus,ShieldCheck,UserRound,LogOut,ClipboardCheck,Search,Ban,Check,TriangleAlert,PictureInPicture2});
export function loadIcons(){document.querySelectorAll('i[data-icon]').forEach(el=>el.replaceWith(icon(el.dataset.icon)))}
