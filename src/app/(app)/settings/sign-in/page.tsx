import { SettingsHeader } from '@/components/settings/SettingsHeader'
import { PasswordSettings } from '@/components/settings/PasswordSettings'
import { DeleteAccount } from '@/components/settings/DeleteAccount'

export default function SignInSettingsPage() {
  return (
    <>
      <SettingsHeader eyebrow="You" title="Sign-in" />
      <PasswordSettings />
      <div className="mt-8"><DeleteAccount /></div>
    </>
  )
}
