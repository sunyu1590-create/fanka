package com.heika.nativeapp.feature.home

import org.junit.Assert.assertEquals
import org.junit.Test

class DailyDeckLogicTest {
    @Test
    fun candidateOrderKeepsServerBalancedOrder() {
        assertEquals(
            listOf(1, 2, 3, 4, 5, 42),
            DailyDeckLogic.preserveCandidateOrder(listOf(1, 2, 3, 4, 5, 42)),
        )
    }

    @Test
    fun invalidAndDuplicateServerIdsAreIgnoredWithoutReordering() {
        assertEquals(listOf(4, 2, 7), DailyDeckLogic.preserveCandidateOrder(listOf(4, 0, 2, 4, -1, 7)))
    }

    @Test
    fun unresolvedOpenedCardsRemainAvailableForContentRecovery() {
        assertEquals(
            listOf(7, 9),
            DailyDeckLogic.unresolvedOpenedIds(listOf(4, 7, 7, 9), setOf(4)),
        )
        assertEquals(emptyList<Int>(), DailyDeckLogic.unresolvedOpenedIds(listOf(4), setOf(4)))
    }

    @Test
    fun membershipAndLuckyBonusBoundariesArePreserved() {
        assertEquals(5, DailyDeckLogic.allowanceFor("free"))
        assertEquals(9, DailyDeckLogic.allowanceFor("plus"))
        assertEquals(13, DailyDeckLogic.allowanceFor("pro"))
        assertEquals(10, DailyDeckLogic.luckyBonusFor(0.0009))
        assertEquals(5, DailyDeckLogic.luckyBonusFor(0.015))
        assertEquals(3, DailyDeckLogic.luckyBonusFor(0.065))
        assertEquals(2, DailyDeckLogic.luckyBonusFor(0.165))
        assertEquals(0, DailyDeckLogic.luckyBonusFor(0.166))
    }

    @Test
    fun flipRetriesUseTheSameAccountDayAndCardIdempotencyKey() {
        val first = DailyDeckLogic.flipIdempotencyKey("2026-11-10", 42)
        assertEquals(first, DailyDeckLogic.flipIdempotencyKey("2026-11-10", 42))
        assertEquals("flip:2026-11-10:42", first)
        assertEquals(false, first == DailyDeckLogic.flipIdempotencyKey("2026-11-11", 42))
        assertEquals(false, first == DailyDeckLogic.flipIdempotencyKey("2026-11-10", 43))
    }
}
