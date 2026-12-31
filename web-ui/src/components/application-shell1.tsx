import {
  ChevronRight,
  ChevronsUpDown,
  LogOut,
  Shield,
  User,
} from "lucide-react";
import { MotionConfig, motion } from "motion/react";
import * as React from "react";
import { Link } from "react-router-dom";
import { cn } from "cn";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
} from "@/components/ui/sidebar";

export type NavItem = {
  label: string;
  icon: React.ComponentType<React.SVGProps<SVGSVGElement>>;
  href: string;
  isActive?: boolean;
  disabled?: boolean;
  children?: NavItem[];
};

export type NavGroup = {
  title: string;
  items: NavItem[];
  defaultOpen?: boolean;
};

export type UserData = {
  name: string;
  email: string;
  avatar: string;
};

export type SidebarData = {
  logo: {
    src: string;
    alt: string;
    title: string;
    description: string;
    version?: string;
  };
  navGroups: NavGroup[];
  footerGroup: NavGroup;
  user?: UserData;
};

const spring = { type: "spring", bounce: 0.18, duration: 0.45 } as const;

const buttonMotion =
  "relative isolate overflow-visible transition-[width,height,padding,background-color,color,transform] duration-200 ease-out group-data-[collapsible=icon]:overflow-hidden active:scale-[0.98] data-active:bg-transparent data-active:hover:bg-sidebar-accent/60 motion-reduce:transition-none motion-reduce:active:scale-100";

const ActivePill = () => (
  <motion.span
    layoutId="sidebar-active-pill"
    transition={spring}
    className="absolute inset-0 -z-10 rounded-md bg-sidebar-accent shadow-xs ring-1 ring-sidebar-border/60"
  />
);

const SidebarLogo = ({ logo }: { logo: SidebarData["logo"] }) => (
  <SidebarMenu>
    <SidebarMenuItem>
      <SidebarMenuButton size="lg" tooltip={logo.title} className="pointer-events-none">
        <div className="flex aspect-square size-8 items-center justify-center rounded-sm bg-primary">
          {logo.src ? (
            <img
              src={logo.src}
              alt={logo.alt}
              className="size-6 text-primary-foreground invert dark:invert-0"
            />
          ) : (
            <Shield className="size-5 text-primary-foreground" />
          )}
        </div>
        <div className="flex flex-col gap-0.5 leading-none">
          <span className="flex items-baseline gap-1.5">
            <span className="font-medium">{logo.title}</span>
            {logo.version ? (
              <span className="text-xs font-normal text-muted-foreground">v{logo.version}</span>
            ) : null}
          </span>
          <span className="text-xs text-muted-foreground">{logo.description}</span>
        </div>
      </SidebarMenuButton>
    </SidebarMenuItem>
  </SidebarMenu>
);

const NavMenuItem = ({
  item,
  active,
  onNavigate,
}: {
  item: NavItem;
  active: string;
  onNavigate: (label: string) => void;
}) => {
  const Icon = item.icon;
  const hasChildren = item.children && item.children.length > 0;

  if (!hasChildren) {
    const isActive = active === item.label;
    const routeLink = item.href.startsWith("/");
    const linkClass = item.disabled ? "pointer-events-none opacity-50" : undefined;
    return (
      <SidebarMenuItem>
        <SidebarMenuButton
          asChild
          isActive={isActive}
          tooltip={item.label}
          className={buttonMotion}
          disabled={item.disabled}
        >
          {routeLink ? (
            <Link
              to={item.href}
              aria-disabled={item.disabled}
              className={linkClass}
              onClick={(event) => {
                if (item.disabled) event.preventDefault();
              }}
            >
              {isActive && <ActivePill />}
              <Icon className="size-4" />
              <span>{item.label}</span>
            </Link>
          ) : (
            <a
              href={item.href}
              aria-disabled={item.disabled}
              className={linkClass}
              onClick={(event) => {
                event.preventDefault();
                if (item.disabled) return;
                onNavigate(item.label);
              }}
            >
              {isActive && <ActivePill />}
              <Icon className="size-4" />
              <span>{item.label}</span>
            </a>
          )}
        </SidebarMenuButton>
      </SidebarMenuItem>
    );
  }

  return (
    <Collapsible asChild defaultOpen className="group/collapsible">
      <SidebarMenuItem>
        <CollapsibleTrigger asChild>
          <SidebarMenuButton className={buttonMotion}>
            <Icon className="size-4" />
            <span>{item.label}</span>
            <ChevronRight className="ml-auto size-4 text-muted-foreground transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] group-data-[state=open]/collapsible:rotate-90 motion-reduce:transition-none" />
          </SidebarMenuButton>
        </CollapsibleTrigger>
        <CollapsibleContent className="overflow-hidden data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down motion-reduce:animate-none">
          <SidebarMenuSub>
            {item.children!.map((child, index) => {
              const isActive = active === child.label;
              return (
                <SidebarMenuSubItem
                  key={child.label}
                  className="animate-in duration-300 fade-in-0 fill-mode-both slide-in-from-left-2 motion-reduce:animate-none"
                  style={{ animationDelay: `${index * 40}ms` }}
                >
                  <SidebarMenuSubButton
                    asChild
                    isActive={isActive}
                    className={buttonMotion}
                  >
                    <a
                      href={child.href}
                      onClick={(event) => {
                        event.preventDefault();
                        onNavigate(child.label);
                      }}
                    >
                      {isActive && <ActivePill />}
                      <span>{child.label}</span>
                    </a>
                  </SidebarMenuSubButton>
                </SidebarMenuSubItem>
              );
            })}
          </SidebarMenuSub>
        </CollapsibleContent>
      </SidebarMenuItem>
    </Collapsible>
  );
};

const NavUser = ({
  user,
  onAccount,
  onLogout,
}: {
  user: UserData;
  onAccount?: () => void;
  onLogout?: () => void;
}) => {
  const initials = user.name
    .split(" ")
    .map((n) => n[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton
              size="lg"
              tooltip={user.name}
              className="transition-[width,height,padding,background-color,transform] duration-200 ease-out active:scale-[0.98] motion-reduce:transition-none data-open:bg-sidebar-accent data-open:text-sidebar-accent-foreground"
            >
              <Avatar className="size-8 rounded-lg">
                {user.avatar ? <AvatarImage src={user.avatar} alt={user.name} /> : null}
                <AvatarFallback className="rounded-lg">{initials}</AvatarFallback>
              </Avatar>
              <div className="grid flex-1 text-left text-sm leading-tight">
                <span className="truncate font-medium">{user.name}</span>
                <span className="truncate text-xs text-muted-foreground">{user.email}</span>
              </div>
              <ChevronsUpDown className="ml-auto size-4 text-muted-foreground" />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            className="w-(--radix-dropdown-menu-trigger-width) min-w-56 rounded-lg duration-200"
            side="bottom"
            align="end"
            sideOffset={6}
          >
            <DropdownMenuLabel className="p-0 font-normal">
              <div className="flex items-center gap-2 px-1 py-1.5 text-left text-sm">
                <Avatar className="size-8 rounded-lg">
                  {user.avatar ? <AvatarImage src={user.avatar} alt={user.name} /> : null}
                  <AvatarFallback className="rounded-lg">{initials}</AvatarFallback>
                </Avatar>
                <div className="grid flex-1 text-left text-sm leading-tight">
                  <span className="truncate font-medium">{user.name}</span>
                  <span className="truncate text-xs text-muted-foreground">{user.email}</span>
                </div>
              </div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="text-xs text-muted-foreground">Account</DropdownMenuLabel>
            <DropdownMenuItem onClick={() => onAccount?.()}>
              <User className="mr-2 size-4" />
              Change password
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={() => onLogout?.()}
              className="text-destructive focus:text-destructive"
            >
              <LogOut className="mr-2 size-4" />
              Log out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
};

function findTrail(data: SidebarData, label: string) {
  for (const group of data.navGroups) {
    for (const item of group.items) {
      if (item.label === label) return [group.title, item.label];
      const child = item.children?.find((entry) => entry.label === label);
      if (child) return [group.title, item.label, child.label];
    }
  }
  return [label];
}

const YangAppSidebar = ({
  data,
  active,
  onNavigate,
  onAccount,
  onLogout,
  ...props
}: React.ComponentProps<typeof Sidebar> & {
  data: SidebarData;
  active: string;
  onNavigate: (label: string) => void;
  onAccount?: () => void;
  onLogout?: () => void;
}) => (
  <Sidebar collapsible="icon" {...props}>
    <SidebarHeader>
      <SidebarLogo logo={data.logo} />
    </SidebarHeader>
    <SidebarContent className="overflow-hidden">
      <ScrollArea className="min-h-0 flex-1">
        {data.navGroups.map((group, groupIndex) => (
          <SidebarGroup
            key={group.title}
            className="animate-in duration-500 fade-in-0 fill-mode-both slide-in-from-left-2 motion-reduce:animate-none"
            style={{ animationDelay: `${groupIndex * 60}ms` }}
          >
            <SidebarGroupLabel>{group.title}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {group.items.map((item) => (
                  <NavMenuItem
                    key={item.label}
                    item={item}
                    active={active}
                    onNavigate={onNavigate}
                  />
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </ScrollArea>
    </SidebarContent>
    <SidebarFooter>
      {data.user ? <NavUser user={data.user} onAccount={onAccount} onLogout={onLogout} /> : null}
    </SidebarFooter>
    <SidebarRail />
  </Sidebar>
);

export interface ApplicationShell1Props {
  className?: string;
  data: SidebarData;
  active: string;
  onNavigate: (label: string) => void;
  onAccount?: () => void;
  onLogout?: () => void;
  headerExtra?: React.ReactNode;
  children: React.ReactNode;
}

export function ApplicationShell1({
  className,
  data,
  active,
  onNavigate,
  onAccount,
  onLogout,
  headerExtra,
  children,
}: ApplicationShell1Props) {
  const trail = findTrail(data, active);

  return (
    <MotionConfig reducedMotion="user">
      <SidebarProvider className={cn(className)}>
        <YangAppSidebar
          data={data}
          active={active}
          onNavigate={onNavigate}
          onAccount={onAccount}
          onLogout={onLogout}
        />
        <SidebarInset>
          <header className="flex h-16 shrink-0 flex-wrap items-center gap-2 border-b px-4">
            <SidebarTrigger className="-ml-1" />
            <Separator orientation="vertical" className="mx-2 hidden h-4 md:block" />
            <Breadcrumb className="hidden min-w-0 flex-1 md:block">
              <BreadcrumbList>
                {trail.map((crumb, index) => {
                  const isLast = index === trail.length - 1;
                  return (
                    <React.Fragment key={`${crumb}-${index}`}>
                      {index > 0 && <BreadcrumbSeparator />}
                      <BreadcrumbItem
                        className="animate-in duration-300 fade-in-0 fill-mode-both slide-in-from-bottom-1 motion-reduce:animate-none"
                        style={{ animationDelay: `${index * 50}ms` }}
                      >
                        {isLast ? (
                          <BreadcrumbPage>{crumb}</BreadcrumbPage>
                        ) : (
                          <BreadcrumbLink href="#">{crumb}</BreadcrumbLink>
                        )}
                      </BreadcrumbItem>
                    </React.Fragment>
                  );
                })}
              </BreadcrumbList>
            </Breadcrumb>
            {headerExtra ? <div className="ml-auto flex items-center gap-2">{headerExtra}</div> : null}
          </header>
          <div className="flex flex-1 flex-col gap-4 p-4 md:p-6">{children}</div>
        </SidebarInset>
      </SidebarProvider>
    </MotionConfig>
  );
}