/* Concurrency checks (light). Markers: DEFECT(category) = a finding of that category's rule is expected on the
 * line; SAFE(category) = no finding of that rule allowed. Lines without a marker must not get any finding.
 * Categories map to rules in src/core/checks/index.ts (CATEGORY_RULES). */

typedef unsigned int u32;
typedef struct {
    u32 depth;
} OsLock;

void os_lock_take(OsLock *l);
void os_lock_give(OsLock *l);
void __disable_irq(void);
void __enable_irq(void);
int  mtx_trylock(OsLock *l);
void mtx_unlock(OsLock *l);
void critical_enter(void);
void critical_exit(void);

static OsLock g_lock;
static OsLock g_other;
static u32    g_items[8];
static u32    g_used;

/* ---- missing-unlock --------------------------------------------------------------------------- */

int push_early_return(u32 v)
{
    os_lock_take(&g_lock);
    if (g_used >= 8U) {
        return -1; /* DEFECT(missing_unlock): g_lock is still taken */
    }
    g_items[g_used] = v;
    g_used++;
    os_lock_give(&g_lock);
    return 0; /* SAFE(missing_unlock): released on the line above */
}

int push_single_exit(u32 v)
{
    int rc = -1;

    os_lock_take(&g_lock);
    if (g_used < 8U) {
        g_items[g_used] = v;
        g_used++;
        rc = 0;
    }
    os_lock_give(&g_lock);
    return rc; /* SAFE(missing_unlock): one exit after the release */
}

void ints_off_falls_through(u32 v)
{
    __disable_irq();
    if (v == 0U) {
        __enable_irq();
        return; /* SAFE(missing_unlock): interrupts are on again */
    }
    g_used = v;
} /* DEFECT(missing_unlock): interrupts stay off on this path */

int find_slot(u32 v)
{
    u32 i;

    os_lock_take(&g_lock);
    for (i = 0U; i < 8U; i++) {
        if (g_items[i] == v) {
            return (int)i; /* DEFECT(missing_unlock): the search returns from inside the locked loop */
        }
    }
    os_lock_give(&g_lock);
    return -1;
}

/* Known limit: a lock released on some paths before one return is not held on *every* path there, so
 * the must-held analysis does not report this return (it keeps correlated conditions quiet). */
int released_on_one_path(u32 v)
{
    os_lock_take(&g_other);
    if (v > 3U) {
        os_lock_give(&g_other);
    }
    return 0;
}

void lock_wrapper_enter(void)
{
    os_lock_take(&g_lock); /* SAFE(missing_unlock): a wrapper that returns locked on purpose */
}

int try_lock(void)
{
    if (mtx_trylock(&g_lock) != 0) {
        return -1; /* SAFE(missing_unlock): try-locks are not followed */
    }
    mtx_unlock(&g_lock);
    return 0;
}

int correlated(u32 v)
{
    if (v != 0U) {
        os_lock_take(&g_lock);
    }
    g_used++;
    if (v != 0U) {
        os_lock_give(&g_lock);
    }
    return 0; /* SAFE(missing_unlock): the lock is not held on every path here */
}

/* ---- data-race -------------------------------------------------------------------------------- */

static u32          s_ticks;
static volatile u32 s_events;
static volatile u32 s_flag;
static u32          s_guarded;
static _Atomic u32  s_atomic;

void timer_isr(void)
{
    s_ticks++;     /* DEFECT(data_race): sched_consume decrements it with interrupts on */
    s_events |= 2U; /* DEFECT(data_race): volatile does not make events_set atomic */
    s_flag = 1U;   /* SAFE(data_race): main code only reads and clears it */
    s_guarded++;   /* SAFE(data_race): main code updates it with interrupts off */
    s_atomic++;    /* SAFE(data_race): atomic object */
}

void sched_consume(void)
{
    while (s_ticks > 0U) {
        s_ticks--;
    }
}

void events_set(u32 mask)
{
    s_events = s_events | mask;
}

u32 flag_poll(void)
{
    u32 f = s_flag;

    s_flag = 0U;
    return f;
}

void guarded_consume(void)
{
    critical_enter();
    if (s_guarded > 0U) {
        s_guarded--;
    }
    critical_exit();
    s_atomic--;
}

void init_counters(void)
{
    s_ticks = 0U;
    s_events = 0U;
}
