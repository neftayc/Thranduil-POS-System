import { ref, type Ref } from 'vue'

type ActionMessages = { success?: string; error: string }

// The repeated «loading, clear message, try, success or error message» block of the screens (F9-T10).
// Several runners can share one message: each keeps its own loading flag.
export const useAsyncAction = (message: Ref<string> = ref('')) => {
  const loading = ref(false)

  const run = async (action: () => Promise<unknown>, { success, error }: ActionMessages) => {
    loading.value = true
    message.value = ''
    try {
      await action()
      if (success) message.value = success
      return true
    } catch (err: any) {
      message.value = err?.data?.statusMessage || err?.message || error
      return false
    } finally {
      loading.value = false
    }
  }

  return { loading, message, run }
}
