import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router-dom'
import RouteError from '@/components/RouteError'
import { router } from '@/App'

// Audit run-6, finding 4: a page that throws is replaced inside the shell, and only a missing chunk is called an update.
afterEach(() => { cleanup(); vi.restoreAllMocks() })

function show(error: Error) {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const Broken = () => { throw error }
  const r = createMemoryRouter([{ element: <><nav>menu</nav><Outlet /></>, children: [{ errorElement: <RouteError />, children: [{ index: true, element: <Broken /> }] }] }])
  render(<RouterProvider router={r} />)
}

describe('RouteError', () => {
  it('a page error keeps the shell and does not claim an update', () => {
    show(new TypeError('motd.trim is not a function'))
    expect(screen.getByText('menu')).toBeTruthy()
    expect(screen.getByRole('alert').textContent).toContain('Something on this page went wrong.')
    expect(screen.queryByText('The app was probably updated.')).toBeNull()
  })
  it('a missing chunk is an update', () => {
    sessionStorage.setItem('mintradar_chunk_reload_at', String(Date.now()))
    show(new Error('Failed to fetch dynamically imported module: /assets/x.js'))
    expect(screen.getByText('The app was probably updated.')).toBeTruthy()
  })
  it('every page route of the app sits under an error element of its own', () => {
    const shell = router.routes[0]!
    expect(shell.children).toHaveLength(1)
    expect(shell.children![0]!.hasErrorBoundary).toBe(true)
    expect(shell.children![0]!.children!.length).toBeGreaterThan(10)
  })
})
