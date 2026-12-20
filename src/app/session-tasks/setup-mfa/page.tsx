import { TaskSetupMFA } from '@clerk/nextjs'

export default function Page() {
  return <TaskSetupMFA redirectUrlComplete="/dashboard" />
}