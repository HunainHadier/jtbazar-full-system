import { useEffect, useState } from 'react'
import { UserRound } from 'lucide-react'
import { isSafeAvatarUrl } from '../../utils/avatarUrl'

interface UserAvatarProps {
  avatarUrl?: string | null
  name?: string | null
  size?: number
  className?: string
}

export function UserAvatar({ avatarUrl, name, size = 19, className = '' }: UserAvatarProps) {
  const [hasError, setHasError] = useState(false)
  useEffect(() => { setHasError(false) }, [avatarUrl])

  if (isSafeAvatarUrl(avatarUrl) && !hasError) {
    return (
      <img
        src={avatarUrl.trim()}
        alt={name || 'User avatar'}
        className={`user-avatar-img ${className}`}
        referrerPolicy="no-referrer"
        onError={() => setHasError(true)}
      />
    )
  }

  if (name && name.trim()) {
    const initial = name.trim().charAt(0).toUpperCase()
    return (
      <span className={`user-avatar-initial ${className}`} aria-hidden="true">
        {initial}
      </span>
    )
  }

  return <UserRound size={size} className={className} aria-hidden="true" />
}
