import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLogout } from '../api/aut.api';
import {
    Home,
    Users,
    Settings,
    HelpCircle,
    ChevronLeft,
    ChevronRight,
    LogOut
} from 'lucide-react'; // Using lucide-react for clean icons

// Define the structure for our navigation items
interface NavItem {
    icon: React.ComponentType<{ className?: string }>;
    label: string;
    id: string;
}

interface SidebarProps {
    activeItem: string;
    setActiveItem: (id: string) => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ activeItem, setActiveItem }) => {
    const [isExpanded, setIsExpanded] = useState<boolean>(true);
    const navigate = useNavigate();
    const logoutMutation = useLogout();

    const username = localStorage.getItem("username") || "Student User";

    const navItems: NavItem[] = [
        { icon: Home, label: 'Prediction', id: 'dashboard' },
        { icon: Users, label: 'Student Record', id: 'analytics' },
        { icon: Settings, label: 'Settings', id: 'settings' },
        { icon: HelpCircle, label: 'Help & Support', id: 'help' },
    ];

    const handleLogout = () => {
        logoutMutation.mutate(undefined, {
            onSuccess: () => {
                navigate('/');
            }
        });
    };

    return (
        <div
            className={`flex flex-col h-screen bg-slate-900 text-slate-100 border-r border-slate-800 transition-all duration-300 ease-in-out relative
        ${isExpanded ? 'w-64' : 'w-20'}`}
        >
            {/* Toggle Button */}
            <button
                onClick={() => setIsExpanded(!isExpanded)}
                className="absolute -right-3 top-7 bg-indigo-600 hover:bg-indigo-500 text-white p-1 rounded-full shadow-md transition-colors duration-200 cursor-pointer"
            >
                {isExpanded ? <ChevronLeft size={16} /> : <ChevronRight size={16} />}
            </button>

            {/* Logo / Header */}
            <div className="flex items-center gap-3 p-6 border-b border-slate-800 overflow-hidden h-20">
                <div className="bg-indigo-600 p-2 rounded-lg flex-shrink-0">
                    <span className="font-bold text-xl tracking-wider text-white">CI</span>
                </div>
                {isExpanded && (
                    <span className="font-semibold text-lg tracking-wide opacity-100 transition-opacity duration-300 whitespace-nowrap">
                        Health Portal
                    </span>
                )}
            </div>

            {/* Navigation Links */}
            <nav className="flex-1 py-6 px-3 space-y-1">
                {navItems.map((item) => {
                    const Icon = item.icon;
                    const isActive = activeItem === item.id;

                    return (
                        <button
                            key={item.id}
                            onClick={() => setActiveItem(item.id)}
                            className={`w-full flex items-center gap-4 px-4 py-3 rounded-xl transition-all duration-200 group relative cursor-pointer
                ${isActive
                                    ? 'bg-indigo-600 text-white font-medium'
                                    : 'text-slate-400 hover:bg-slate-800 hover:text-slate-100'
                                }`}
                        >
                            <Icon className={`w-5 h-5 flex-shrink-0 ${isActive ? 'text-white' : 'group-hover:text-slate-100'}`} />

                            {isExpanded ? (
                                <span className="whitespace-nowrap transition-opacity duration-200">
                                    {item.label}
                                </span>
                            ) : (
                                /* Tooltip for collapsed state */
                                <span className="absolute left-full rounded-md px-2 py-1 ml-6 bg-slate-950 text-slate-200 text-xs invisible opacity-0 -translate-x-3 transition-all group-hover:visible group-hover:opacity-100 group-hover:translate-x-0 whitespace-nowrap z-50">
                                    {item.label}
                                </span>
                            )}
                        </button>
                    );
                })}
            </nav>

            {/* User Profile / Footer Section */}
            <div className="p-4 border-t border-slate-800 flex items-center justify-between gap-3 overflow-hidden h-20">
                <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-full border-2 border-slate-700 bg-indigo-600 text-white flex items-center justify-center font-bold text-sm uppercase flex-shrink-0">
                        {username.slice(0, 2)}
                    </div>
                    {isExpanded && (
                        <div className="flex flex-col min-w-0 transition-opacity duration-300">
                            <span className="text-sm font-medium truncate">{username}</span>
                            <span className="text-xs text-slate-500 truncate">Logged in</span>
                        </div>
                    )}
                </div>

                {isExpanded && (
                    <button 
                        onClick={handleLogout}
                        disabled={logoutMutation.isPending}
                        className="text-slate-500 hover:text-rose-400 transition-colors p-1 rounded-lg hover:bg-slate-800 cursor-pointer disabled:opacity-50"
                        title="Sign Out"
                    >
                        <LogOut size={18} />
                    </button>
                )}
            </div>
        </div>
    );
};