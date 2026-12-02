"use client";

import { ReactNode } from "react";

interface RevealProps {
  children: ReactNode;
  className?: string;
  delay?: number;
}

export function Reveal({ children, className = "", delay = 0 }: RevealProps) {
  const style = {
    animation: `fadeIn 0.6s ease-out ${delay}ms both`,
  };

  return (
    <div className={className} style={style}>
      {children}
    </div>
  );
}
