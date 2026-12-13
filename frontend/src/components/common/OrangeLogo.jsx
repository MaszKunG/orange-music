import React from 'react';
import { Link } from 'react-router-dom';

export default function OrangeLogo({ className = 'h-9', showText = true, size = 34 }) {
  return (
    <Link to="/" className={`flex items-center space-x-2 group cursor-pointer flex-shrink-0 select-none ${className}`}>
      {/* โลโก้ StudyMusic */}
      <div className="relative flex items-center justify-center transition-transform duration-300 group-hover:scale-105 flex-shrink-0">
        <img
          src="/logo.png"
          alt="StudyMusic Logo"
          width={size}
          height={size}
          style={{ width: size, height: size }}
          className="object-contain drop-shadow-[0_0_8px_rgba(255,122,0,0.35)]"
        />
      </div>

      {showText && (
        <div className="flex flex-col">
          <div className="flex items-center space-x-1 whitespace-nowrap">
            <span className="font-bold tracking-tight text-base sm:text-lg text-white font-sans group-hover:text-orange-400 transition-colors">
              Study<span className="text-orange-500">Music</span>
            </span>
          </div>
          <span className="text-[10px] text-text-muted -mt-1 hidden sm:block">
            เว็บไซต์ฟังเพลงฟรีออนไลน์
          </span>
        </div>
      )}
    </Link>
  );
}
