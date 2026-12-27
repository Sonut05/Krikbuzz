import { Outlet } from 'react-router-dom';
import { Footer } from '@/components/layout/Footer';
import { MobileNav } from '@/components/layout/MobileNav';
import { Navbar } from '@/components/layout/Navbar';

export function AppShell() {
  return (
    <div className="relative min-h-screen overflow-x-clip bg-[#10241b] text-[#f6f1e1]">
      <a href="#main-content" className="kb-skip-link">
        Skip to main content
      </a>
      <div
        aria-hidden="true"
        className="kb-stadium-grid pointer-events-none fixed inset-0 -z-10 opacity-45 [mask-image:radial-gradient(ellipse_at_top,black_18%,transparent_72%)]"
      />
      <Navbar />
      <main
        id="main-content"
        className="kb-fade-in mx-auto w-full max-w-7xl px-4 pb-10 pt-5 sm:px-6 sm:pt-7 lg:px-8 lg:pt-9"
      >
        <Outlet />
      </main>
      <Footer />
      <MobileNav />
    </div>
  );
}

