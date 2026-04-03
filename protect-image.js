;(function () {
  function isImageTarget (target) {
    if (!target || target.nodeType !== 1) return false
    return !!target.closest('img, .arc-slice, .photo3d-expand-image, .cover, [data-protect-image]')
  }

  document.addEventListener('contextmenu', function (e) {
    if (isImageTarget(e.target)) {
      e.preventDefault()
    }
  }, true)

  document.addEventListener('dragstart', function (e) {
    if (isImageTarget(e.target)) {
      e.preventDefault()
    }
  }, true)

  document.addEventListener('selectstart', function (e) {
    if (isImageTarget(e.target)) {
      e.preventDefault()
    }
  }, true)
})()
