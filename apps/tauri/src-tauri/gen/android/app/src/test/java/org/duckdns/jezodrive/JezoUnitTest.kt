package org.duckdns.jezodrive

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** Plain JVM tests for the parts without Android dependencies. */
class JezoUnitTest {
  @Test
  fun versionsCompareNumerically() {
    assertTrue(UpdateCheck.compare("1.10.0", "1.9.9") > 0)
    assertTrue(UpdateCheck.compare("1.0.0", "1.0.0") == 0)
    assertTrue(UpdateCheck.compare("0.9.12", "1.0.0") < 0)
    assertTrue(UpdateCheck.compare("2.0.0-beta", "1.99.0") > 0)
  }

  @Test
  fun fileNamesAreSafe() {
    assertEquals("evil.pdf", JezoFiles.safeName("../../evil.pdf"))
    assertEquals("a_b_.docx", JezoFiles.safeName("a:b?.docx"))
    assertEquals("download", JezoFiles.safeName("   "))
    val long = JezoFiles.safeName("x".repeat(400) + ".xlsx")
    assertEquals(180, long.length)
    assertTrue(long.endsWith(".xlsx"))
  }

  @Test
  fun knowsTwelveFileTypes() {
    assertEquals(12, JezoFiles.TYPES.size)
    assertEquals("application/pdf", JezoFiles.TYPES["pdf"])
  }
}
