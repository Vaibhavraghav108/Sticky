import { MotionConfig } from 'motion/react'
import { TooltipProvider } from '@/components/ui/tooltip'
import { SiteHeader } from '@/components/site-header'
import { Audiences, Explore, Features, Founders, Tokens, Hero, HowItWorks, Pace, Privacy, SiteFooter } from '@/components/sections'
import { nav } from '@/content'

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <TooltipProvider delayDuration={300}>
        <a href="#main" className="sr-only z-50 rounded-md bg-card px-4 py-2 focus:not-sr-only focus:fixed focus:top-3 focus:left-3">
          Skip to content
        </a>
        <SiteHeader links={nav} />
        <main id="main">
          <Hero />
          <HowItWorks />
          <Features />
          <Audiences />
          <Explore />
          <Pace />
          <Tokens />
          <Privacy />
          <Founders />
        </main>
        <SiteFooter />
      </TooltipProvider>
    </MotionConfig>
  )
}
