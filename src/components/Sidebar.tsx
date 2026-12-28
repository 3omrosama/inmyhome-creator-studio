import React from 'react';
import { ChevronLeft, X } from 'lucide-react';
import { DOMAIN_ORDER, MODULE_REGISTRY } from '../config/modules';
import { getPathForModule } from '../config/routes';
import { TRANSLATIONS } from '../i18n/translations';
import type { Locale, ModuleId } from '../types/studio';

interface SidebarProps {
  activeModule: ModuleId;
  locale: Locale;
  collapsed: boolean;
  mobileOpen: boolean;
  workspaceName: string;
  onSelectModule: (id: ModuleId) => void;
  onToggleCollapse: () => void;
  onCloseMobile: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeModule,
  locale,
  collapsed,
  mobileOpen,
  workspaceName,
  onSelectModule,
  onToggleCollapse,
  onCloseMobile,
}) => {
  const t = TRANSLATIONS[locale];

  const renderNavContent = (isCompact: boolean) => (
    <div className="flex flex-col h-full">
      <div className="h-16 px-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[#2563EB] flex items-center justify-center text-white font-bold text-sm shrink-0">
            N
          </div>
          {!isCompact && (
            <span className="font-semibold text-sm tracking-tight text-slate-900 dark:text-slate-100 truncate">
              {workspaceName || t.brand.name}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label={isCompact ? 'Expand sidebar' : 'Collapse sidebar'}
          className="hidden lg:inline-flex items-center justify-center w-7 h-7 rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
        >
          <ChevronLeft
            className={`w-4 h-4 transition-transform rtl:scale-x-[-1] ${
              isCompact ? 'rotate-180' : ''
            }`}
          />
        </button>

        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation"
          className="lg:hidden inline-flex items-center justify-center w-8 h-8 rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {DOMAIN_ORDER.map((domainId) => {
          const domainModules = MODULE_REGISTRY.filter((m) => m.domain === domainId);
          return (
            <div key={domainId}>
              {!isCompact && (
                <div className="px-2.5 mb-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  {t.domains[domainId]}
                </div>
              )}
              <ul className="space-y-0.5">
                {domainModules.map((mod) => {
                  const Icon = mod.icon;
                  const isActive = activeModule === mod.id;
                  const label = t.modules[mod.id].title;
                  const href = getPathForModule(mod.id);
                  return (
                    <li key={mod.id}>
                      <a
                        href={href}
                        aria-current={isActive ? 'page' : undefined}
                        onClick={(e) => {
                          if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                            e.preventDefault();
                            onSelectModule(mod.id);
                            onCloseMobile();
                          }
                        }}
                        title={isCompact ? label : undefined}
                        className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-start text-sm transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-[#2563EB]/12 text-[#2563EB] dark:text-[#60A5FA] font-medium'
                            : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-white'
                        } ${isCompact ? 'justify-center px-0' : ''}`}
                      >
                        <Icon className="w-4 h-4 shrink-0" />
                        {!isCompact && (
                          <span className="truncate flex-1">{label}</span>
                        )}
                        {!isCompact && mod.status === 'planned' && (
                          <span className="text-[10px] font-mono tabular-nums text-slate-400 dark:text-slate-500 shrink-0">
                            P{mod.phase}
                          </span>
                        )}
                      </a>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>
    </div>
  );

  return (
    <>
      {/* Desktop & Tablet Sidebar */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 border-e border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] transition-all duration-200 ${
          collapsed ? 'w-[72px]' : 'w-[264px]'
        }`}
      >
        {renderNavContent(collapsed)}
      </aside>

      {/* Mobile Drawer Overlay */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-[280px] max-w-[85vw] h-full bg-white dark:bg-[#111827] border-e border-slate-200 dark:border-slate-800 flex flex-col">
            {renderNavContent(false)}
          </aside>
        </div>
      )}
    </>
  );
};
