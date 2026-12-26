"use client";

import { BadgeCheck, Bell, ClipboardList, LogOut, Settings, Users } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Badge } from "@/components/ui/badge";

interface FacilityHeaderProps {
  facilityName: string;
  facilityType: string;
  totalStaff: number;
  activeServices: number;
  verificationStatus: string;
}

export function FacilityHeader({
  facilityName,
  facilityType,
  totalStaff,
  activeServices,
  verificationStatus,
}: FacilityHeaderProps) {
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <div className="flex items-center justify-between gap-4 px-4 py-2.5 md:px-6">
        <div className="min-w-0">
          <h1 className="truncate text-sm font-semibold">{facilityName}</h1>
          <p className="text-xs text-muted-foreground">{facilityType}</p>
        </div>

        <div className="hidden flex-wrap items-center justify-center gap-2 sm:flex">
          {verificationStatus === "VERIFIED" && (
            <Badge className="gap-1 rounded-lg bg-green-100 text-green-800">
              <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" /> Verified
            </Badge>
          )}
          <Badge variant="outline" className="gap-1 rounded-lg">
            <Users className="h-3.5 w-3.5" aria-hidden="true" /> {totalStaff} staff
          </Badge>
          <Badge variant="outline" className="gap-1 rounded-lg">
            <ClipboardList className="h-3.5 w-3.5" aria-hidden="true" /> {activeServices} services
          </Badge>
        </div>

        <div className="ml-auto flex items-center gap-2">
          <Button variant="ghost" size="icon" className="relative" aria-label="Notifications">
            <Bell className="h-4 w-4" aria-hidden="true" />
          </Button>

          {/* User Menu */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="sm" className="gap-2 rounded-lg">
                <div className="hidden sm:block text-right">
                  <p className="text-sm font-medium">Admin</p>
                  <p className="text-xs text-muted-foreground">Facility</p>
                </div>
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-muted text-muted-foreground">
                  <Settings className="h-4 w-4" aria-hidden="true" />
                </div>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <div className="px-2 py-1.5 text-sm">
                <p className="font-medium">{facilityName}</p>
                <p className="text-xs text-muted-foreground">{facilityType}</p>
              </div>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <Link href="/lab/organization" className="flex items-center gap-2 cursor-pointer">
                  <Settings className="h-4 w-4" />
                  <span>Organization Settings</span>
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link href="/lab/staff-management" className="flex items-center gap-2 cursor-pointer">
                  <span>Staff Management</span>
                </Link>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <a href="/api/auth/logout" className="flex items-center gap-2 cursor-pointer text-destructive">
                  <LogOut className="h-4 w-4" />
                  <span>Sign Out</span>
                </a>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </header>
  );
}
