import { useState } from 'react'
import { Menu, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Sheet, SheetClose, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { BrandLink } from '@/components/brand'
import { Container } from '@/components/section'

type Link = { href: string; label: string }

export function SiteHeader({ links }: { links: readonly Link[] }) {
  const [open, setOpen] = useState(false)
  return (
    <header className="sticky top-0 z-40 border-b border-border/70 bg-background/90 backdrop-blur supports-[backdrop-filter]:bg-background/75">
      <Container className="flex h-16 items-center gap-4">
        <BrandLink />
        <nav aria-label="Main" className="ml-auto hidden md:block">
          <ul className="flex items-center gap-1">
            {links.map((l) => (
              <li key={l.href}>
                <a href={l.href} className="rounded-md px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground">
                  {l.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger asChild>
            <Button variant="ghost" size="icon" className="ml-auto size-11 md:hidden" aria-label="Open menu">
              <Menu className="size-5" />
            </Button>
          </SheetTrigger>
          <SheetContent side="right" showCloseButton={false} className="w-[82vw] max-w-xs bg-card" onCloseAutoFocus={(e) => e.preventDefault()}>
            <SheetHeader className="flex-row items-center justify-between">
              <SheetTitle>Menu</SheetTitle>
              <SheetClose asChild>
                <Button variant="ghost" size="icon" className="-mr-2 size-11" aria-label="Close menu">
                  <X className="size-5" />
                </Button>
              </SheetClose>
            </SheetHeader>
            <nav aria-label="Mobile" className="px-4">
              <ul className="flex flex-col">
                {links.map((l) => (
                  <li key={l.href} className="border-b border-border last:border-0">
                    <a href={l.href} onClick={(e) => { e.preventDefault(); setOpen(false); setTimeout(() => { document.querySelector(l.href)?.scrollIntoView(); history.replaceState(null, '', l.href) }, 320) }} className="block py-4 text-lg font-medium">
                      {l.label}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          </SheetContent>
        </Sheet>
      </Container>
    </header>
  )
}
