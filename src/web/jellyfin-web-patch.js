(function() {
    console.log('[JellyfinWebPatch] Installing patches...');

    // ========================================
    // 1. Patch OSD and mouse cursor timeout to 1s instead of 3s
    // 2. Patch pause-after-click delay to 50ms instead of 300ms
    // ========================================
    
    // Wrap setTimeout to intercept specific timeout values
    const originalSetTimeout = window.setTimeout;
    const setTimeoutCallStack = new WeakMap();
    
    window.setTimeout = function(callback, delay, ...args) {
        let modifiedDelay = delay;
        
        // Patch 3000ms -> 1000ms (OSD/cursor timeout)
        // This is commonly used by video OSD and mouse cursor hiding in jellyfin-web
        if (delay === 3000) {
            console.log('[JellyfinWebPatch] setTimeout(3000ms) -> setTimeout(1000ms)');
            modifiedDelay = 1000;
        }
        // Patch 300ms -> 50ms (click-to-pause delay)
        // This is used for detecting single vs double clicks in video player
        else if (delay === 300) {
            console.log('[JellyfinWebPatch] setTimeout(300ms) -> setTimeout(50ms)');
            modifiedDelay = 50;
        }
        
        return originalSetTimeout.call(this, callback, modifiedDelay, ...args);
    };
    console.log('[JellyfinWebPatch] setTimeout patched for timeouts and delays');

    // ========================================
    // 3. Add custom keyboard shortcuts
    // ========================================
    
    const setupKeyboardShortcuts = () => {
        document.addEventListener('keydown', (e) => {
            // Skip if user is typing in an input field
            const target = e.target;
            if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
                return;
            }

            // Get the current player
            const player = window._mpvVideoPlayerInstance;
            
            if (!player || !player._core) {
                return; // No player active
            }

            const core = player._core;
            const shiftPressed = e.shiftKey;

            // Shift + Left Arrow: seek -3 exact
            if (shiftPressed && e.key === 'ArrowLeft') {
                e.preventDefault();
                e.stopPropagation();
                console.log('[JellyfinWebPatch] Shift+Left: seek -3s exact');
                const currentTime = core.currentTime();
                if (currentTime !== null) {
                    core.currentTime(Math.max(0, currentTime - 3000));
                }
                return;
            }

            // Shift + Right Arrow: seek +3 exact
            if (shiftPressed && e.key === 'ArrowRight') {
                e.preventDefault();
                e.stopPropagation();
                console.log('[JellyfinWebPatch] Shift+Right: seek +3s exact');
                const currentTime = core.currentTime();
                if (currentTime !== null) {
                    const duration = core.duration();
                    const newTime = currentTime + 3000;
                    if (duration) {
                        core.currentTime(Math.min(newTime, duration));
                    } else {
                        core.currentTime(newTime);
                    }
                }
                return;
            }

            // '(' key: decrease speed by 0.1
            // Handle both direct '(' and Shift+5 (varies by keyboard layout)
            if (e.key === '(' || (e.key === '5' && shiftPressed)) {
                e.preventDefault();
                e.stopPropagation();
                const currentRate = core.getPlaybackRate();
                const newRate = Math.max(0.1, Math.round((currentRate - 0.1) * 10) / 10);
                console.log('[JellyfinWebPatch] ( key: speed', currentRate.toFixed(1), '->', newRate.toFixed(1));
                core.setPlaybackRate(newRate);
                // Notify the native side
                if (window.jmpNative) {
                    window.jmpNative.notifyRateChange(newRate);
                }
                // Show notification
                showNotification(`Speed: ${newRate.toFixed(1)}x`);
                return;
            }

            // ')' key: increase speed by 0.1
            // Handle both direct ')' and Shift+0 (varies by keyboard layout)
            if (e.key === ')' || (e.key === '°' && shiftPressed)) {
                e.preventDefault();
                e.stopPropagation();
                const currentRate = core.getPlaybackRate();
                const newRate = Math.min(4.0, Math.round((currentRate + 0.1) * 10) / 10);
                console.log('[JellyfinWebPatch] ) key: speed', currentRate.toFixed(1), '->', newRate.toFixed(1));
                core.setPlaybackRate(newRate);
                // Notify the native side
                if (window.jmpNative) {
                    window.jmpNative.notifyRateChange(newRate);
                }
                // Show notification
                showNotification(`Speed: ${newRate.toFixed(1)}x`);
                return;
            }

            // 'a' or 'A' key: cycle audio track
            if (e.key.toLowerCase() === 'a') {
                e.preventDefault();
                e.stopPropagation();
                console.log('[JellyfinWebPatch] A key: cycle audio track');
                
                // Get available audio tracks
                const options = player._currentPlayOptions;
                if (options && options.mediaSource) {
                    const audioStreams = options.mediaSource.MediaStreams.filter(s => s.Type === 'Audio');
                    if (audioStreams.length > 1) {
                        // Find current audio stream
                        const currentIndex = options.mediaSource.DefaultAudioStreamIndex ?? -1;
                        let nextIndex = 0;
                        
                        for (let i = 0; i < audioStreams.length; i++) {
                            if (audioStreams[i].Index === currentIndex) {
                                nextIndex = (i + 1) % audioStreams.length;
                                break;
                            }
                        }
                        
                        const nextStream = audioStreams[nextIndex];
                        console.log('[JellyfinWebPatch] Switching to audio track:', nextStream.Index);
                        player.setAudioStreamIndex(nextStream.Index);
                        
                        // Update mediaSource to reflect the change
                        options.mediaSource.DefaultAudioStreamIndex = nextStream.Index;
                        
                        // Show notification
                        const displayName = nextStream.DisplayTitle || nextStream.Language || `Track ${nextIndex + 1}`;
                        showNotification(`Audio: ${displayName}`);
                    } else if (audioStreams.length === 1) {
                        showNotification('Only one audio track available');
                    }
                }
                return;
            }

            // 's' or 'S' key: cycle subtitle track
            if (e.key.toLowerCase() === 's') {
                e.preventDefault();
                e.stopPropagation();
                console.log('[JellyfinWebPatch] S key: cycle subtitle track');
                
                // Get available subtitle tracks
                const options = player._currentPlayOptions;
                if (options && options.mediaSource) {
                    const subStreams = options.mediaSource.MediaStreams.filter(s => s.Type === 'Subtitle' && !s.IsExternal);
                    const currentIndex = options.mediaSource.DefaultSubtitleStreamIndex ?? -1;
                    
                    // Cycle through: off -> sub1 -> sub2 -> ... -> off
                    let nextIndex = -1;
                    let displayMessage = 'Subtitles: Off';
                    
                    if (currentIndex === -1 && subStreams.length > 0) {
                        // Currently off, enable first subtitle
                        nextIndex = subStreams[0].Index;
                        displayMessage = `Subtitles: ${subStreams[0].DisplayTitle || subStreams[0].Language || 'Track 1'}`;
                    } else {
                        // Find current subtitle and move to next
                        for (let i = 0; i < subStreams.length; i++) {
                            if (subStreams[i].Index === currentIndex) {
                                if (i < subStreams.length - 1) {
                                    nextIndex = subStreams[i + 1].Index;
                                    displayMessage = `Subtitles: ${subStreams[i + 1].DisplayTitle || subStreams[i + 1].Language || `Track ${i + 2}`}`;
                                } else {
                                    nextIndex = -1; // Turn off
                                    displayMessage = 'Subtitles: Off';
                                }
                                break;
                            }
                        }
                    }
                    
                    console.log('[JellyfinWebPatch] Switching to subtitle track:', nextIndex);
                    player.setSubtitleStreamIndex(nextIndex);
                    
                    // Update mediaSource to reflect the change
                    options.mediaSource.DefaultSubtitleStreamIndex = nextIndex;
                    
                    // Show notification
                    showNotification(displayMessage);
                } else {
                    showNotification('No subtitles available');
                }
                return;
            }
        }, true); // Use capture phase to intercept before jellyfin-web

        console.log('[JellyfinWebPatch] Custom keyboard shortcuts installed');
    };

    // ========================================
    // 4. Add horizontal mouse wheel support
    // ========================================
    
    const setupMouseWheelShortcuts = () => {
        document.addEventListener('wheel', (e) => {
            // Check if there's horizontal scrolling (deltaX more prominent than deltaY)
            if (Math.abs(e.deltaX) > Math.abs(e.deltaY) && Math.abs(e.deltaX) > 5) {
                const player = window._mpvVideoPlayerInstance;
                if (!player || !player._core) {
                    return;
                }

                // Only handle wheel events when video is playing
                const videoDialog = player._videoDialog;
                if (!videoDialog) {
                    return;
                }

                e.preventDefault();
                e.stopPropagation();

                const core = player._core;
                const currentTime = core.currentTime();
                
                if (currentTime === null) return;

                // deltaX > 0 means scrolling right (seek backward)
                // deltaX < 0 means scrolling left (seek forward)
                const seekAmount = e.deltaX > 0 ? -3000 : 3000;
                
                console.log('[JellyfinWebPatch] Horizontal wheel: seek', seekAmount > 0 ? '+3s' : '-3s');
                
                const newTime = currentTime + seekAmount;
                const duration = core.duration();
                
                if (seekAmount < 0) {
                    core.currentTime(Math.max(0, newTime));
                } else if (duration) {
                    core.currentTime(Math.min(newTime, duration));
                } else {
                    core.currentTime(newTime);
                }
            }
        }, true); // Use capture phase

        console.log('[JellyfinWebPatch] Horizontal mouse wheel support installed');
    };

    // ========================================
    // Helper: Show notification
    // ========================================
    
    function showNotification(message) {
        // Try to use jellyfin-web's toast if available
        if (window.require) {
            try {
                window.require(['toast'], function(toast) {
                    if (toast && toast.default) {
                        toast.default(message);
                        return;
                    }
                });
            } catch (e) {
                console.log('[JellyfinWebPatch] Toast module not available:', e);
            }
        }
        
        // Fallback: console log
        console.log('[JellyfinWebPatch] Notification:', message);
    }

    // ========================================
    // Initialize all patches
    // ========================================
    
    // Wait for DOM to be ready
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => {
            setupKeyboardShortcuts();
            setupMouseWheelShortcuts();
        });
    } else {
        setupKeyboardShortcuts();
        setupMouseWheelShortcuts();
    }

    console.log('[JellyfinWebPatch] All patches installed successfully');
})();
