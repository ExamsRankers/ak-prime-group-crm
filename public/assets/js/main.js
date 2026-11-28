"use strict";

/* =====================================================
   PRIME CRM - HOMEPAGE JAVASCRIPT
   File: public/assets/js/main.js
===================================================== */

document.addEventListener("DOMContentLoaded", () => {

  /* -----------------------------------------
     1. MOBILE NAVIGATION
  ----------------------------------------- */

  const menuToggle = document.getElementById("menuToggle");
  const navLinks = document.getElementById("navLinks");

  if (menuToggle && navLinks) {

    function openMenu() {
      navLinks.classList.add("active");
      menuToggle.setAttribute("aria-expanded", "true");
      menuToggle.setAttribute("aria-label", "Close navigation menu");
      menuToggle.textContent = "✕";
    }

    function closeMenu() {
      navLinks.classList.remove("active");
      menuToggle.setAttribute("aria-expanded", "false");
      menuToggle.setAttribute("aria-label", "Open navigation menu");
      menuToggle.textContent = "☰";
    }

    function toggleMenu() {
      const isOpen = menuToggle.getAttribute("aria-expanded") === "true";

      if (isOpen) {
        closeMenu();
      } else {
        openMenu();
      }
    }

    menuToggle.addEventListener("click", toggleMenu);

    // Close menu after clicking a navigation link
    navLinks.querySelectorAll("a").forEach((link) => {
      link.addEventListener("click", () => {
        closeMenu();
      });
    });

    // Close menu with Escape key
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        closeMenu();
        menuToggle.focus();
      }
    });

    // Close menu when clicking outside
    document.addEventListener("click", (event) => {
      const clickedInsideMenu = navLinks.contains(event.target);
      const clickedToggle = menuToggle.contains(event.target);

      if (!clickedInsideMenu && !clickedToggle) {
        closeMenu();
      }
    });

    // Close mobile menu when switching to desktop width
    window.addEventListener("resize", () => {
      if (window.innerWidth > 850) {
        closeMenu();
      }
    });
  }


  /* -----------------------------------------
     2. DYNAMIC COPYRIGHT YEAR
  ----------------------------------------- */

  const currentYear = document.getElementById("currentYear");

  if (currentYear) {
    currentYear.textContent = new Date().getFullYear();
  }


  /* -----------------------------------------
     3. ACCESSIBLE SMOOTH NAVIGATION
  ----------------------------------------- */

  const internalLinks = document.querySelectorAll(
    'a[href^="#"]'
  );

  internalLinks.forEach((link) => {

    link.addEventListener("click", (event) => {

      const targetId = link.getAttribute("href");

      if (!targetId || targetId === "#") {
        return;
      }

      const targetElement = document.querySelector(targetId);

      if (!targetElement) {
        return;
      }

      event.preventDefault();

      targetElement.scrollIntoView({
        behavior: window.matchMedia(
          "(prefers-reduced-motion: reduce)"
        ).matches ? "auto" : "smooth",
        block: "start"
      });

      // Update URL hash without causing a second jump
      if (window.location.hash !== targetId) {
        history.pushState(null, "", targetId);
      }
    });

  });


  /* -----------------------------------------
     4. HEADER SCROLL SHADOW
  ----------------------------------------- */

  const header = document.querySelector(".header");

  function updateHeader() {
    if (!header) return;

    if (window.scrollY > 20) {
      header.style.boxShadow =
        "0 8px 30px rgba(0, 0, 0, 0.20)";
    } else {
      header.style.boxShadow = "none";
    }
  }

  window.addEventListener("scroll", updateHeader, {
    passive: true
  });

  updateHeader();


  /* -----------------------------------------
     5. CURRENT PAGE INITIALIZATION
  ----------------------------------------- */

  console.info("PRIME CRM Homepage initialized successfully.");

});
