var photo3D = function (ele, parameter) {
  var option = parameter || {}
  var rotateX = typeof option.rotateX === 'number' ? option.rotateX : -12
  var rotateY = typeof option.rotateY === 'number' ? option.rotateY : 0
  var interTime = typeof option.interTime === 'number' ? option.interTime : 4200
  var isAutoPlay = option.isAutoPlay
  if (isAutoPlay === null || isAutoPlay === undefined) {
    isAutoPlay = true
  }

  var pauseOnHover = option.pauseOnHover
  if (pauseOnHover === null || pauseOnHover === undefined) {
    pauseOnHover = false
  }

  var wheelZoom = option.wheelZoom
  if (wheelZoom === null || wheelZoom === undefined) {
    wheelZoom = true
  }
  var zoomScale = typeof option.zoomScale === 'number' ? option.zoomScale : 1
  var zoomMin = typeof option.zoomMin === 'number' ? Math.max(0.3, option.zoomMin) : 0.72
  var zoomMax = typeof option.zoomMax === 'number' ? Math.max(zoomMin + 0.1, option.zoomMax) : 1.65
  var zoomStep = typeof option.zoomStep === 'number' ? Math.max(0.01, option.zoomStep) : 0.08
  var baseRotateX = rotateX
  var baseRotateY = rotateY
  var baseZoomScale = zoomScale

  var expandDuration = typeof option.expandDuration === 'number'
    ? Math.max(200, option.expandDuration)
    : 560

  var maxCardWidth = typeof option.maxCardWidth === 'number' ? Math.max(80, option.maxCardWidth) : 220
  var maxCardHeight = typeof option.maxCardHeight === 'number' ? Math.max(80, option.maxCardHeight) : 160
  var cardGap = typeof option.cardGap === 'number' ? Math.max(0, option.cardGap) : 24

  var curveDepthOption = typeof option.curveDepth === 'number' ? Math.max(4, option.curveDepth) : null
  var curveRadiusScaleOption = typeof option.curveRadiusScale === 'number' ? Math.max(0.1, option.curveRadiusScale) : null
  var curveSegmentsOption = typeof option.curveSegments === 'number'
    ? Math.max(8, Math.min(64, Math.round(option.curveSegments)))
    : null
  var sliceOverlapOption = typeof option.sliceOverlap === 'number'
    ? Math.max(0, Math.min(3, option.sliceOverlap))
    : null

  var hasCustomRadius = typeof option.radius === 'number'

  var wrap = ele.querySelector('.wrap') || ele.querySelector('div')
  if (!wrap) return
  var dragSurface = ele
  if (option.dragTarget) {
    if (typeof option.dragTarget === 'string') {
      dragSurface = document.querySelector(option.dragTarget) || ele
    } else if (option.dragTarget && typeof option.dragTarget.addEventListener === 'function') {
      dragSurface = option.dragTarget
    }
  }

  var cards = []
  var radius = 0
  var isSceneActive = true
  var isDragging = false
  var isHovering = false
  var isNavigating = false
  var curX = 0
  var curY = 0
  var dragRateX = 0.35
  var dragRateY = 0.2
  var dragThreshold = typeof option.dragThreshold === 'number' ? Math.max(2, option.dragThreshold) : 6
  var rotateXMin = -35
  var rotateXMax = 35
  var pendingLayout = false
  var needsRelayoutAfterEntry = false
  var dragStartX = 0
  var dragStartY = 0
  var didDrag = false
  var suppressClickUntil = 0
  var isEntryAnimating = false
  var entryAnimRaf = 0
  var entryWrapOffsetY = 0
  var entryLiftY = 0
  var focusAnimRaf = 0
  var isFocusAnimating = false
  var onActiveIndexChange = typeof option.onActiveIndexChange === 'function'
    ? option.onActiveIndexChange
    : null
  var lastNotifiedIndex = -1

  function easeOutCubic (t) {
    var x = Math.max(0, Math.min(1, t))
    return 1 - Math.pow(1 - x, 3)
  }

  function easeInOutCubic (t) {
    var x = Math.max(0, Math.min(1, t))
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2
  }

  function normalizeDeg (deg) {
    var value = deg % 360
    if (value > 180) value -= 360
    if (value < -180) value += 360
    return value
  }

  function getCurrentActiveIndex () {
    var total = cards.length
    if (!total) return -1

    var stepDeg = 360 / total
    var rawIndex = -rotateY / stepDeg
    var index = rawIndex < 0 ? Math.ceil(rawIndex) : Math.floor(rawIndex)
    var normalized = ((index % total) + total) % total
    return normalized
  }

  function notifyActiveIndexChange (force) {
    if (!onActiveIndexChange || !cards.length) return

    var activeIndex = getCurrentActiveIndex()
    if (activeIndex < 0) return

    if (!force && activeIndex === lastNotifiedIndex) return
    lastNotifiedIndex = activeIndex
    onActiveIndexChange(activeIndex)
  }

  function setCardsInteractive (enabled) {
    cards.forEach(function (card) {
      card.style.pointerEvents = enabled ? '' : 'none'
    })
  }

  function setDragCursor (cursor) {
    ele.style.cursor = cursor
    if (dragSurface && dragSurface !== ele) {
      dragSurface.style.cursor = cursor
    }
  }

  function stopFocusAnimation () {
    if (focusAnimRaf) {
      window.cancelAnimationFrame(focusAnimRaf)
      focusAnimRaf = 0
    }
    isFocusAnimating = false
  }

  function focusCardByIndex (index, options) {
    if (isNavigating) return

    refreshCards()
    if (!cards.length) return

    var parsedIndex = typeof index === 'number' ? index : parseInt(index, 10)
    if (isNaN(parsedIndex)) return
    parsedIndex = Math.max(0, Math.min(cards.length - 1, Math.round(parsedIndex)))

    if (isEntryAnimating) {
      stopEntryAnimation(true)
    }
    stopFocusAnimation()

    var opts = options || {}
    var duration = typeof opts.duration === 'number'
      ? Math.max(180, opts.duration)
      : 620
    var stepDeg = 360 / cards.length
    var targetMod = normalizeDeg(-parsedIndex * stepDeg)
    var currentMod = normalizeDeg(rotateY)
    var shortestDelta = normalizeDeg(targetMod - currentMod)
    var startRotateY = rotateY
    var targetRotateY = rotateY + shortestDelta

    if (Math.abs(shortestDelta) < 0.01) {
      rotateY = targetRotateY
      render()
      return
    }

    isFocusAnimating = true
    if (!isDragging && !isNavigating) {
      setDragCursor('default')
    }
    var startTime = performance.now()

    function animateFocus (now) {
      if (!isFocusAnimating || isNavigating) {
        stopFocusAnimation()
        return
      }
      var raw = (now - startTime) / duration
      var progress = Math.max(0, Math.min(1, raw))
      var eased = easeInOutCubic(progress)
      rotateY = startRotateY + (targetRotateY - startRotateY) * eased
      render()

      if (progress < 1) {
        focusAnimRaf = window.requestAnimationFrame(animateFocus)
        return
      }

      rotateY = targetRotateY
      render()
      stopFocusAnimation()
      if (!isDragging && !isNavigating && !isEntryAnimating) {
        setDragCursor('grab')
      }
    }

    focusAnimRaf = window.requestAnimationFrame(animateFocus)
  }

  function resetViewForEntry () {
    rotateX = baseRotateX
    rotateY = baseRotateY
    zoomScale = baseZoomScale
    entryWrapOffsetY = 0
    entryLiftY = 0
  }

  function stopEntryAnimation (snapToCircle) {
    if (entryAnimRaf) {
      window.cancelAnimationFrame(entryAnimRaf)
      entryAnimRaf = 0
    }
    if (!isEntryAnimating) {
      if (snapToCircle) {
        layoutCards()
        render()
      }
      return
    }

    isEntryAnimating = false
    entryWrapOffsetY = 0
    entryLiftY = 0
    cards.forEach(function (card) {
      card.style.opacity = '1'
    })
    setCardsInteractive(true)
    if (!isDragging && !isNavigating) {
      setDragCursor('grab')
    }

    if (snapToCircle) {
      layoutCards()
      render()
    }
  }

  function getBaseRadius () {
    if (hasCustomRadius) return option.radius
    return Math.max(180, Math.min(ele.clientWidth * 0.34, 430))
  }

  function getMaxRadiusByViewport () {
    var limitByWidth = ele.clientWidth * 0.46
    var limitByHeight = ele.clientHeight * 0.42
    return Math.max(150, Math.min(limitByWidth, limitByHeight))
  }

  function getImageDisplaySize (img) {
    var naturalW = img.naturalWidth
    var naturalH = img.naturalHeight

    if (naturalW && naturalH) {
      var scale = Math.min(maxCardWidth / naturalW, maxCardHeight / naturalH, 1)
      return {
        width: Math.max(60, naturalW * scale),
        height: Math.max(45, naturalH * scale)
      }
    }

    var rect = img.getBoundingClientRect()
    var width = rect.width || parseFloat(window.getComputedStyle(img).width) || 140
    var height = rect.height || parseFloat(window.getComputedStyle(img).height) || 100
    return {
      width: width,
      height: height
    }
  }

  function getCurveSegments (cardWidth) {
    if (curveSegmentsOption !== null) return curveSegmentsOption
    // Performance-aware default:
    // keep enough slices for a smooth arc, but reduce DOM load as image count grows.
    var totalCards = Math.max(cards.length || 0, 1)
    var base = Math.round(cardWidth / 10) + 6
    var densityPenalty = totalCards > 10 ? Math.round((totalCards - 10) * 0.8) : 0
    return Math.max(12, Math.min(30, base - densityPenalty))
  }

  function getSliceOverlap (cardWidth, segments) {
    if (sliceOverlapOption !== null) return sliceOverlapOption
    var averageSlice = cardWidth / Math.max(segments, 1)
    return Math.max(1, Math.min(2.2, averageSlice / 3.6))
  }

  function getMinRadiusForGap (cardWidths, total) {
    if (total < 2) return 0
    var halfStepAngle = Math.PI / total
    var safeSin = Math.max(Math.sin(halfStepAngle), 0.01)
    var minRadius = 0

    cardWidths.forEach(function (width) {
      minRadius = Math.max(minRadius, (width + cardGap) / (2 * safeSin))
    })

    return minRadius
  }

  function getBendRadius (cardWidth, ringRadius, slotAngle) {
    if (curveDepthOption !== null) {
      var depth = Math.min(curveDepthOption, cardWidth * 0.45)
      return (cardWidth * cardWidth) / (8 * depth) + depth / 2
    }

    if (curveRadiusScaleOption !== null) {
      return Math.max(cardWidth * 0.55, ringRadius * curveRadiusScaleOption)
    }

    // Auto curvature:
    // keep curvature visibly close to the ring from the first frame.
    var safeRingRadius = Math.max(ringRadius, cardWidth * 0.6)
    var gapAngle = cardGap / safeRingRadius
    var slotArcLimit = Math.max(0.16, slotAngle - gapAngle)
    var slotSafeRadius = Math.max(cardWidth * 0.58, cardWidth / (2 * Math.sin(slotArcLimit / 2)))
    var ringMatchRadius = Math.max(cardWidth * 0.58, safeRingRadius * 0.72)
    var blendToSlotSafe = 0.18

    return ringMatchRadius + (slotSafeRadius - ringMatchRadius) * blendToSlotSafe
  }

  function getCardsFromWrap () {
    var list = []
    Array.prototype.forEach.call(wrap.children, function (node) {
      if (node.tagName && node.tagName.toLowerCase() === 'a') {
        list.push(node)
      }
    })
    if (!list.length) {
      list = Array.prototype.slice.call(wrap.querySelectorAll('a'))
    }
    return list
  }

  function expandAndNavigate (card, href) {
    if (!href || isNavigating || isEntryAnimating) return

    var img = card.querySelector('img')
    var source = img && (img.currentSrc || img.getAttribute('src'))
    if (!source) {
      window.location.href = href
      return
    }

    isNavigating = true
    isHovering = false
    setDragCursor('default')
    var disappearDuration = Math.max(160, Math.round(expandDuration * 0.42))

    var rect = card.getBoundingClientRect()
    var viewportWidth = window.innerWidth
    var viewportHeight = window.innerHeight
    var ratio = img.naturalWidth && img.naturalHeight
      ? img.naturalWidth / img.naturalHeight
      : rect.width / Math.max(1, rect.height)

    var targetWidth = viewportWidth
    var targetHeight = targetWidth / ratio
    if (targetHeight < viewportHeight) {
      targetHeight = viewportHeight
      targetWidth = targetHeight * ratio
    }

    var targetLeft = (viewportWidth - targetWidth) / 2
    var targetTop = (viewportHeight - targetHeight) / 2

    var overlay = document.createElement('div')
    overlay.className = 'photo3d-expand-overlay'

    var expandImg = document.createElement('img')
    expandImg.className = 'photo3d-expand-image'
    expandImg.src = source
    expandImg.style.left = rect.left + 'px'
    expandImg.style.top = rect.top + 'px'
    expandImg.style.width = rect.width + 'px'
    expandImg.style.height = rect.height + 'px'
    expandImg.style.opacity = '1'
    expandImg.style.transform = 'scale(1)'
    expandImg.style.filter = 'blur(0px)'
    expandImg.style.transition = 'left ' + expandDuration + 'ms cubic-bezier(0.22, 1, 0.36, 1), top ' + expandDuration + 'ms cubic-bezier(0.22, 1, 0.36, 1), width ' + expandDuration + 'ms cubic-bezier(0.22, 1, 0.36, 1), height ' + expandDuration + 'ms cubic-bezier(0.22, 1, 0.36, 1), border-radius ' + expandDuration + 'ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow ' + expandDuration + 'ms cubic-bezier(0.22, 1, 0.36, 1), opacity ' + disappearDuration + 'ms cubic-bezier(0.4, 0, 1, 1), transform ' + disappearDuration + 'ms cubic-bezier(0.22, 1, 0.36, 1), filter ' + disappearDuration + 'ms cubic-bezier(0.4, 0, 1, 1)'

    overlay.appendChild(expandImg)
    document.body.appendChild(overlay)
    document.body.classList.add('photo3d-expanding')

    window.requestAnimationFrame(function () {
      overlay.classList.add('is-active')
      expandImg.style.left = targetLeft + 'px'
      expandImg.style.top = targetTop + 'px'
      expandImg.style.width = targetWidth + 'px'
      expandImg.style.height = targetHeight + 'px'
    })

    window.setTimeout(function () {
      overlay.classList.add('is-disappearing')
      expandImg.style.opacity = '0'
      expandImg.style.transform = 'scale(1.08)'
      expandImg.style.filter = 'blur(2.5px)'
    }, expandDuration + 36)

    window.setTimeout(function () {
      window.location.href = href
    }, expandDuration + disappearDuration + 72)
  }

  function bindCardEvents (card) {
    if (card.dataset.photo3dBound === '1') return
    card.dataset.photo3dBound = '1'

    card.addEventListener('mouseenter', function () {
      if (pauseOnHover && !isNavigating) {
        isHovering = true
      }
    })

    card.addEventListener('mouseleave', function () {
      if (pauseOnHover) {
        isHovering = false
      }
    })

    card.addEventListener('click', function (e) {
      if (!e) return
      if (isEntryAnimating) return
      if (Date.now() < suppressClickUntil || didDrag) {
        didDrag = false
        return
      }
      e.preventDefault()
      if (e.stopPropagation) {
        e.stopPropagation()
      }
      expandAndNavigate(card, card.getAttribute('href'))
    })

    var img = card.querySelector('img')
    if (img && img.dataset.photo3dLoadBound !== '1') {
      img.dataset.photo3dLoadBound = '1'
      img.addEventListener('load', scheduleLayout)
      img.addEventListener('error', function () {
        if (card.parentNode === wrap) {
          wrap.removeChild(card)
        }
        scheduleLayout()
      })
    }
  }

  function refreshCards () {
    cards = getCardsFromWrap()
    cards.forEach(function (card) {
      var img = card.querySelector('img')
      if (!img && card.parentNode === wrap) {
        wrap.removeChild(card)
      } else if (img && img.complete && img.naturalWidth === 0 && card.parentNode === wrap) {
        wrap.removeChild(card)
      }
    })
    cards = getCardsFromWrap()
    cards.forEach(function (card) {
      bindCardEvents(card)
    })
  }

  function buildCurvedCard (card, size, ringRadius, slotAngle) {
    var img = card.querySelector('img')
    if (!img) return

    var source = img.currentSrc || img.getAttribute('src')
    if (!source) return

    var cardWidth = size.width
    var cardHeight = size.height
    var segments = getCurveSegments(cardWidth)
    var overlap = getSliceOverlap(cardWidth, segments)
    var bendRadius = getBendRadius(cardWidth, ringRadius, slotAngle)

    var signature = [
      Math.round(cardWidth),
      Math.round(cardHeight),
      Math.round(bendRadius),
      segments,
      Math.round(overlap * 100) / 100,
      source
    ].join('|')

    card.style.width = cardWidth + 'px'
    card.style.height = cardHeight + 'px'
    card.style.transformStyle = 'preserve-3d'
    img.style.opacity = '0'
    img.style.pointerEvents = 'none'

    if (card.dataset.curveSignature === signature) return
    card.dataset.curveSignature = signature

    var panel = card.querySelector('.arc-image')
    if (!panel) {
      panel = document.createElement('div')
      panel.className = 'arc-image'
      card.appendChild(panel)
    }

    panel.style.width = cardWidth + 'px'
    panel.style.height = cardHeight + 'px'
    panel.innerHTML = ''

    var sliceWidth = cardWidth / segments
    var cornerRadius = 0

    for (var i = 0; i < segments; i++) {
      var extraLeft = i === 0 ? 0 : overlap * 0.5
      var extraRight = i === segments - 1 ? 0 : overlap * 0.5
      var sliceLeft = i * sliceWidth - extraLeft
      var currentSliceWidth = sliceWidth + extraLeft + extraRight
      var x = sliceLeft + currentSliceWidth * 0.5 - cardWidth / 2
      var safeX = Math.max(-bendRadius + 0.01, Math.min(bendRadius - 0.01, x))
      var theta = Math.asin(safeX / bendRadius)
      var xPos = bendRadius * Math.sin(theta)
      var zPos = -(bendRadius - Math.sqrt(bendRadius * bendRadius - safeX * safeX))
      var slice = document.createElement('span')

      slice.className = 'arc-slice'
      slice.style.width = currentSliceWidth + 'px'
      slice.style.height = cardHeight + 'px'
      slice.style.backgroundImage = 'url("' + source + '")'
      slice.style.backgroundSize = cardWidth + 'px ' + cardHeight + 'px'
      slice.style.backgroundPosition = (-sliceLeft) + 'px 0px'
      slice.style.transform = 'translate(-50%, -50%) translateX(' + xPos + 'px) translateZ(' + zPos + 'px) rotateY(' + (theta * 180 / Math.PI) + 'deg)'

      if (i === 0) {
        slice.style.borderTopLeftRadius = cornerRadius + 'px'
        slice.style.borderBottomLeftRadius = cornerRadius + 'px'
      }
      if (i === segments - 1) {
        slice.style.borderTopRightRadius = cornerRadius + 'px'
        slice.style.borderBottomRightRadius = cornerRadius + 'px'
      }

      panel.appendChild(slice)
    }

  }

  function layoutCards () {
    if (!cards.length) return

    var cardSizes = cards.map(function (card) {
      var img = card.querySelector('img')
      if (!img) {
        return { width: 140, height: 100 }
      }
      return getImageDisplaySize(img)
    })

    var widths = cardSizes.map(function (size) {
      return size.width
    })

    var total = cards.length
    var minRadiusByGap = getMinRadiusForGap(widths, total)
    var nextRadius = Math.max(getBaseRadius(), minRadiusByGap)

    if (!hasCustomRadius) {
      var maxRadius = getMaxRadiusByViewport()
      if (nextRadius > maxRadius) {
        var scale = maxRadius / nextRadius
        if (scale < 1) {
          cardSizes = cardSizes.map(function (size) {
            return {
              width: Math.max(70, size.width * scale),
              height: Math.max(50, size.height * scale)
            }
          })
          widths = cardSizes.map(function (size) {
            return size.width
          })
          minRadiusByGap = getMinRadiusForGap(widths, total)
          nextRadius = Math.max(minRadiusByGap, 150)
        }
      }
    }

    radius = nextRadius

    var stepDeg = 360 / total
    var stepRad = (Math.PI * 2) / total

    cards.forEach(function (card, index) {
      card.style.left = '50%'
      card.style.top = '50%'
      card.style.transform = 'translate(-50%, -50%) rotateY(' + (index * stepDeg) + 'deg) translateZ(' + radius + 'px)'
      card.style.opacity = '1'
      buildCurvedCard(card, cardSizes[index], radius, stepRad)
    })
  }

  function playEntryAnimation () {
    stopFocusAnimation()
    stopEntryAnimation(false)
    needsRelayoutAfterEntry = false
    resetViewForEntry()
    refreshCards()
    layoutCards()
    if (!cards.length || isNavigating) {
      render()
      return
    }

    isEntryAnimating = true
    isDragging = false
    setDragCursor('default')
    setCardsInteractive(false)

    var total = cards.length
    var stepDeg = 360 / total
    cards.forEach(function (card) {
      card.style.left = '50%'
      card.style.top = '50%'
    })

    // Arc-consistent sequential entry:
    // 1) keep all cards already curved and visible at the bottom
    // 2) order: first -> last -> second last -> ...
    // 3) each card rises and brightens while staying on the same ring radius
    var riseDistance = Math.max(maxCardHeight + 120, Math.min(ele.clientHeight * 0.58, 460))
    var maxOrder = Math.max(total - 1, 1)
    var sequenceHeadroom = 0.62
    var idleOpacity = 0.18
    var preCurveHold = 140
    var duration = Math.max(760, Math.min(1600, 520 + total * 54))
    var totalDuration = preCurveHold + duration

    function applyEntryFrame (progress) {
      var safeProgress = Math.max(0, Math.min(1, progress))
      entryLiftY = 0
      cards.forEach(function (card, index) {
        var orderIndex = index === 0 ? 0 : total - index
        var delay = maxOrder > 0 ? (orderIndex / maxOrder) * sequenceHeadroom : 0
        var localProgress = (safeProgress - delay) / Math.max(0.01, 1 - delay)
        localProgress = Math.max(0, Math.min(1, localProgress))
        var enterT = easeOutCubic(localProgress)
        var finalDeg = index * stepDeg
        // Bottom-to-top entry on a fixed curved ring.
        var currentLiftY = riseDistance * (1 - enterT)
        card.style.transform = 'translate(-50%, -50%) translateY(' + currentLiftY + 'px) rotateY(' + finalDeg + 'deg) translateZ(' + radius + 'px)'
        card.style.opacity = String(idleOpacity + (1 - idleOpacity) * enterT)
      })

      // No extra full-circle spin during entry; cards move into target slots on the ring.
      entryWrapOffsetY = 0

      render()
    }

    // Put cards at the very first keyframe immediately to avoid a one-frame jump
    // from the static circle to the entry line.
    applyEntryFrame(0)

    var startTime = performance.now()

    function animate (now) {
      var elapsed = now - startTime
      var progress = 0

      if (elapsed <= preCurveHold) {
        progress = 0
      } else {
        var raw = (elapsed - preCurveHold) / duration
        progress = Math.max(0, Math.min(1, raw))
      }

      applyEntryFrame(progress)

      if (elapsed < totalDuration && isEntryAnimating) {
        entryAnimRaf = window.requestAnimationFrame(animate)
        return
      }

      entryAnimRaf = 0
      isEntryAnimating = false
      entryWrapOffsetY = 0
      entryLiftY = 0
      cards.forEach(function (card, index) {
        card.style.transform = 'translate(-50%, -50%) rotateY(' + (index * stepDeg) + 'deg) translateZ(' + radius + 'px)'
        card.style.opacity = '1'
      })
      setCardsInteractive(true)
      suppressClickUntil = Date.now() + 120
      if (!isNavigating) {
        setDragCursor('grab')
      }
      render()

      if (needsRelayoutAfterEntry) {
        needsRelayoutAfterEntry = false
        scheduleLayout()
      }
    }

    entryAnimRaf = window.requestAnimationFrame(animate)
  }

  function render () {
    wrap.style.transform = 'translateY(' + entryLiftY + 'px) rotateX(' + rotateX + 'deg) rotateY(' + (rotateY + entryWrapOffsetY) + 'deg) scale3d(' + zoomScale + ', ' + zoomScale + ', ' + zoomScale + ')'
    notifyActiveIndexChange(false)
  }

  function scheduleLayout () {
    stopFocusAnimation()
    if (isEntryAnimating) {
      needsRelayoutAfterEntry = true
      return
    }
    if (pendingLayout) return
    pendingLayout = true

    window.requestAnimationFrame(function () {
      pendingLayout = false
      stopEntryAnimation(false)
      refreshCards()
      layoutCards()
      render()
    })
  }

  function move (e) {
    if (!isDragging || isNavigating || isEntryAnimating) return
    var event = e || window.event
    var point = null
    if (event && event.touches && event.touches.length) {
      point = event.touches[0]
      if (event.cancelable && event.preventDefault) {
        event.preventDefault()
      }
    } else if (event && event.changedTouches && event.changedTouches.length) {
      point = event.changedTouches[0]
    } else {
      point = event
    }
    if (!point) return

    var diffX = point.clientX - curX
    var diffY = point.clientY - curY
    curX = point.clientX
    curY = point.clientY
    rotateY += diffX * dragRateX
    rotateX -= diffY * dragRateY
    rotateX = Math.min(rotateXMax, Math.max(rotateXMin, rotateX))
    if (!didDrag) {
      var totalMove = Math.abs(point.clientX - dragStartX) + Math.abs(point.clientY - dragStartY)
      if (totalMove > dragThreshold) {
        didDrag = true
      }
    }
    render()
  }

  function stopDrag () {
    if (!isDragging) return
    isDragging = false
    if (didDrag) {
      suppressClickUntil = Date.now() + 220
    }
    setDragCursor('grab')
    window.removeEventListener('mousemove', move)
    window.removeEventListener('mouseup', stopDrag)
    window.removeEventListener('touchmove', move)
    window.removeEventListener('touchend', stopDrag)
    window.removeEventListener('touchcancel', stopDrag)
  }

  dragSurface.addEventListener('mousedown', function (e) {
    stopFocusAnimation()
    if (e && typeof e.button === 'number' && e.button !== 0) return
    if (isNavigating || isEntryAnimating) return
    var event = e || window.event
    isDragging = true
    curX = event.clientX
    curY = event.clientY
    dragStartX = curX
    dragStartY = curY
    didDrag = false
    setDragCursor('grabbing')
    window.addEventListener('mousemove', move)
    window.addEventListener('mouseup', stopDrag)
    if (event && event.preventDefault) {
      event.preventDefault()
    }
  })

  dragSurface.addEventListener('touchstart', function (e) {
    stopFocusAnimation()
    if (isNavigating || isEntryAnimating) return
    if (!e || !e.touches || e.touches.length !== 1) return
    var point = e.touches[0]
    isDragging = true
    curX = point.clientX
    curY = point.clientY
    dragStartX = curX
    dragStartY = curY
    didDrag = false
    setDragCursor('grabbing')
    window.addEventListener('touchmove', move, { passive: false })
    window.addEventListener('touchend', stopDrag, { passive: true })
    window.addEventListener('touchcancel', stopDrag, { passive: true })
    if (e.cancelable && e.preventDefault) {
      e.preventDefault()
    }
  }, { passive: false })

  ele.addEventListener('wheel', function (e) {
    if (!wheelZoom || isNavigating || isEntryAnimating) return
    if (e && e.preventDefault) {
      e.preventDefault()
    }
    var delta = e && typeof e.deltaY === 'number' ? e.deltaY : 0
    if (!delta) return
    var factor = Math.min(Math.abs(delta) / 120, 1.5)
    var step = zoomStep * factor
    zoomScale += delta < 0 ? step : -step
    zoomScale = Math.max(zoomMin, Math.min(zoomMax, zoomScale))
    render()
  }, { passive: false })

  window.addEventListener('resize', scheduleLayout)

  var observer = new MutationObserver(function () {
    scheduleLayout()
  })

  observer.observe(wrap, {
    childList: true
  })

  refreshCards()
  layoutCards()
  render()
  setDragCursor('grab')
  ele.photo3DRefresh = scheduleLayout
  ele.photo3DEnter = playEntryAnimation
  ele.photo3DFocus = function (index, options) {
    focusCardByIndex(index, options || {})
  }
  ele.photo3DGetCardCount = function () {
    refreshCards()
    return cards.length
  }
  ele.photo3DGetActiveIndex = function () {
    refreshCards()
    return getCurrentActiveIndex()
  }
  ele.photo3DGetInterTime = function () {
    return interTime
  }
  ele.photo3DSetActiveIndexListener = function (listener) {
    onActiveIndexChange = typeof listener === 'function' ? listener : null
    lastNotifiedIndex = -1
    notifyActiveIndexChange(true)
  }
  ele.photo3DStopEntry = function () {
    stopFocusAnimation()
    stopEntryAnimation(true)
  }
  ele.photo3DSetActive = function (active) {
    isSceneActive = active !== false
    if (isSceneActive) {
      if (!isDragging && !isNavigating && !isEntryAnimating) {
        setDragCursor('grab')
      }
    } else if (!isNavigating) {
      stopFocusAnimation()
      setDragCursor('default')
    }
  }

  var speed = cards.length > 0 ? (360 / cards.length) / interTime : 0
  var lastTime = performance.now()

  function autoPlay (now) {
    var delta = now - lastTime
    lastTime = now

    if (isSceneActive && isAutoPlay && !isDragging && !isHovering && !isNavigating && !isEntryAnimating && !isFocusAnimating && cards.length > 0) {
      speed = (360 / cards.length) / interTime
      rotateY -= speed * delta
      render()
    }

    window.requestAnimationFrame(autoPlay)
  }

  window.requestAnimationFrame(autoPlay)
}

;(function initSitePreloader () {
  var root = document.documentElement
  var body = document.body
  var preloader = document.getElementById('sitePreloader')
  if (!root || !body || !preloader) return

  var revealDuration = 1280
  var holdAfterReveal = 500
  var minDuration = revealDuration
  var doorDuration = 940
  var cleanupDelay = 180
  var startedAt = Date.now()
  var finished = false
  var openingStarted = false
  var openTimer = 0
  var holdTimer = 0
  var waitForHundredTimer = 0
  var releaseTimer = 0
  var cleanupTimer = 0
  var loadingFallbackTimer = 0
  var percentRaf = 0
  var displayedPercent = 0
  var targetPercent = 0
  var finalRampActive = false
  var finalRampStartedAt = 0
  var finalRampDuration = 0
  var finalRampFrom = 0
  var preloaderLines = preloader.querySelectorAll('.tst-preloader-line')
  var percentWrap = preloader.querySelector('.tst-preloader-percent')
  var percentCurrent = preloader.querySelector('.tst-preloader-percent-current')
  var percentNext = preloader.querySelector('.tst-preloader-percent-next')

  var prefersReducedMotion = false
  if (window.matchMedia) {
    prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  }

  body.classList.add('is-loading')
  root.classList.add('is-animating')

  function formatPercent (value) {
    var clamped = Math.max(0, Math.min(100, Math.round(value)))
    return clamped + '%'
  }

  function setLineProgress (progress) {
    if (!preloaderLines || !preloaderLines.length) return
    var clamped = Math.max(0, Math.min(1, progress))
    var transformValue = 'translateX(-50%) scaleY(' + clamped + ')'
    for (var i = 0; i < preloaderLines.length; i++) {
      preloaderLines[i].style.transform = transformValue
    }
  }

  function commitPercent (value) {
    displayedPercent = Math.max(0, Math.min(100, Math.round(value)))
    var text = formatPercent(displayedPercent)
    if (percentCurrent) percentCurrent.textContent = text
    if (percentNext) percentNext.textContent = text
    setLineProgress(displayedPercent / 100)
  }

  function clearPercentMotion () {
    if (percentRaf) {
      window.cancelAnimationFrame(percentRaf)
      percentRaf = 0
    }
  }

  function rollPercentTo (value, immediate) {
    var clamped = Math.max(0, Math.min(100, Math.round(value)))
    if (!immediate && clamped <= displayedPercent) {
      return
    }
    if (prefersReducedMotion || !percentCurrent || !percentNext) {
      clearPercentMotion()
    }
    commitPercent(clamped)
  }

  function stepPercentProgress () {
    percentRaf = 0
    if (openingStarted) return

    var now = Date.now()
    var autoTarget = 0

    if (finalRampActive) {
      var rampProgress = finalRampDuration <= 0 ? 1 : Math.min(1, (now - finalRampStartedAt) / finalRampDuration)
      autoTarget = Math.round(finalRampFrom + (100 - finalRampFrom) * rampProgress)
    } else {
      var progress = Math.min(1, (now - startedAt) / minDuration)
      // Match the line reveal's "fast then slow" pacing.
      var easedProgress = 1 - Math.pow(1 - progress, 2.35)
      autoTarget = Math.floor(easedProgress * 100)
    }

    if (autoTarget > targetPercent) {
      targetPercent = autoTarget
    }

    if (displayedPercent < targetPercent) {
      rollPercentTo(targetPercent, false)
    }

    if (!openingStarted) {
      percentRaf = window.requestAnimationFrame(stepPercentProgress)
    }
  }

  function setPercentTarget (value, immediate) {
    var clamped = Math.max(0, Math.min(100, Math.round(value)))
    if (clamped > targetPercent) {
      targetPercent = clamped
    }

    if (immediate) {
      rollPercentTo(clamped, true)
      return
    }

    if (!percentRaf && !openingStarted) {
      percentRaf = window.requestAnimationFrame(stepPercentProgress)
    }
  }

  function beginFinalRamp (waitMs) {
    finalRampActive = true
    finalRampStartedAt = Date.now()
    finalRampFrom = Math.max(displayedPercent, targetPercent)
    finalRampDuration = Math.max(180, waitMs)
  }

  function waitForHundredThenOpen () {
    if (openingStarted) return
    if (displayedPercent >= 100) {
      if (!holdTimer) {
        // Freeze at 100% to avoid any extra flick/jump before opening.
        clearPercentMotion()
        targetPercent = 100
        finalRampActive = false
        commitPercent(100)
        holdTimer = window.setTimeout(function () {
          holdTimer = 0
          openDoorsAndReveal()
        }, holdAfterReveal)
      }
      return
    }

    setPercentTarget(100, false)
    waitForHundredTimer = window.setTimeout(function () {
      waitForHundredTimer = 0
      waitForHundredThenOpen()
    }, 34)
  }

  function removePreloaderNode () {
    clearPercentMotion()
    body.classList.remove('is-preloader-opening')
    if (openTimer) {
      window.clearTimeout(openTimer)
      openTimer = 0
    }
    if (waitForHundredTimer) {
      window.clearTimeout(waitForHundredTimer)
      waitForHundredTimer = 0
    }
    if (holdTimer) {
      window.clearTimeout(holdTimer)
      holdTimer = 0
    }
    if (releaseTimer) {
      window.clearTimeout(releaseTimer)
      releaseTimer = 0
    }
    if (cleanupTimer) {
      window.clearTimeout(cleanupTimer)
      cleanupTimer = 0
    }
    if (loadingFallbackTimer) {
      window.clearTimeout(loadingFallbackTimer)
      loadingFallbackTimer = 0
    }

    if (preloader && preloader.parentNode) {
      preloader.parentNode.removeChild(preloader)
    }
  }

  function openDoorsAndReveal () {
    if (openingStarted) return
    openingStarted = true

    root.classList.remove('is-animating')
    if (displayedPercent < 100) {
      setPercentTarget(100, true)
    }

    if (prefersReducedMotion) {
      body.classList.remove('is-loading')
      body.classList.remove('is-preloader-opening')
      removePreloaderNode()
      return
    }

    body.classList.add('is-preloader-opening')

    releaseTimer = window.setTimeout(function () {
      releaseTimer = 0
      body.classList.remove('is-loading')
    }, doorDuration)

    cleanupTimer = window.setTimeout(function () {
      cleanupTimer = 0
      removePreloaderNode()
    }, doorDuration + cleanupDelay)
  }

  function finishLoading () {
    if (finished) return
    finished = true

    if (loadingFallbackTimer) {
      window.clearTimeout(loadingFallbackTimer)
      loadingFallbackTimer = 0
    }

    var elapsed = Date.now() - startedAt
    var waitToReveal = Math.max(0, minDuration - elapsed)
    if (waitToReveal > 40) {
      beginFinalRamp(waitToReveal)
    } else {
      setPercentTarget(100, false)
    }

    openTimer = window.setTimeout(function () {
      openTimer = 0
      waitForHundredThenOpen()
    }, waitToReveal)
  }

  commitPercent(0)
  setPercentTarget(1, false)

  if (document.readyState === 'complete') {
    finishLoading()
  } else {
    window.addEventListener('load', finishLoading, { once: true })
    // Fallback: if any resource stalls, still release the page.
    loadingFallbackTimer = window.setTimeout(finishLoading, 4600)
  }
})()
