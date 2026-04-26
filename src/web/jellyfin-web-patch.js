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

            // Shift + Left Arrow: seek -3 with OSD
            if (shiftPressed && e.key === 'ArrowLeft') {
                e.preventDefault();
                e.stopPropagation();
                console.log('[JellyfinWebPatch] Shift+Left: seek -3s');
                if (window.jmpNative && window.jmpNative.mpvCommand) {
                    window.jmpNative.mpvCommand('osd-msg-bar seek -3 exact');
                }
                return;
            }

            // Shift + Right Arrow: seek +3 with OSD
            if (shiftPressed && e.key === 'ArrowRight') {
                e.preventDefault();
                e.stopPropagation();
                console.log('[JellyfinWebPatch] Shift+Right: seek +3s');
                if (window.jmpNative && window.jmpNative.mpvCommand) {
                    window.jmpNative.mpvCommand('osd-msg-bar seek 3 exact');
                }
                return;
            }

            // '(' key: decrease speed by 0.1 with OSD
            // Handle both direct '(' and Shift+5 (varies by keyboard layout)
            if (e.key === '(' || (e.key === '5' && shiftPressed)) {
                e.preventDefault();
                e.stopPropagation();
                console.log('[JellyfinWebPatch] ( key: decrease speed');
                if (window.jmpNative && window.jmpNative.mpvCommand) {
                    window.jmpNative.mpvCommand('osd-msg add speed -0.1');
                }
                return;
            }

            // ')' key: increase speed by 0.1 with OSD
            // Handle both direct ')' and Shift+0 (varies by keyboard layout)
            if (e.key === ')' || (e.key === '°' && shiftPressed)) {
                e.preventDefault();
                e.stopPropagation();
                console.log('[JellyfinWebPatch] ) key: increase speed');
                if (window.jmpNative && window.jmpNative.mpvCommand) {
                    window.jmpNative.mpvCommand('osd-msg add speed 0.1');
                }
                return;
            }

            // 'a' or 'A' key: cycle audio track
            if (e.key.toLowerCase() === 'a') {
                e.preventDefault();
                e.stopPropagation();
                console.log('[JellyfinWebPatch] A key: cycle audio track');
                
                const playbackManager = window._jmpPlaybackManager;
                const activePlayer = playbackManager?.getCurrentPlayer ? playbackManager.getCurrentPlayer() : player;
                const audioStreams = playbackManager?.audioTracks ? playbackManager.audioTracks(activePlayer) : [];

                if (audioStreams.length > 1 && playbackManager?.setAudioStreamIndex && playbackManager?.getAudioStreamIndex) {
                    const currentIndex = playbackManager.getAudioStreamIndex(activePlayer);
                    let nextIdx = 0;

                    for (let i = 0; i < audioStreams.length; i++) {
                        if (audioStreams[i].Index === currentIndex) {
                            nextIdx = (i + 1) % audioStreams.length;
                            break;
                        }
                    }

                    const nextStream = audioStreams[nextIdx];
                    const displayName = nextStream.DisplayTitle || nextStream.Language || `Track ${nextIdx + 1}`;
                    console.log('[JellyfinWebPatch] Switching to audio track via playbackManager:', nextStream.Index, displayName);

                    playbackManager.setAudioStreamIndex(nextStream.Index, activePlayer);

                    if (window.jmpNative && window.jmpNative.mpvCommand) {
                        window.jmpNative.mpvCommand(`show-text "Audio: ${displayName}" 2000`);
                    }
                } else {
                    console.log('[JellyfinWebPatch] Audio track change unavailable');
                }
                return;
            }

            // 's' or 'S' key: cycle subtitle track
            if (e.key.toLowerCase() === 's') {
                e.preventDefault();
                e.stopPropagation();
                console.log('[JellyfinWebPatch] S key: cycle subtitle track');
                
                const playbackManager = window._jmpPlaybackManager;
                const activePlayer = playbackManager?.getCurrentPlayer ? playbackManager.getCurrentPlayer() : player;
                const subStreams = playbackManager?.subtitleTracks ? playbackManager.subtitleTracks(activePlayer) : [];

                if (playbackManager?.setSubtitleStreamIndex && playbackManager?.getSubtitleStreamIndex) {
                    const currentIndex = playbackManager.getSubtitleStreamIndex(activePlayer) ?? -1;
                    let nextIndex = -1;
                    let displayMessage = 'Subtitles: Off';

                    if (currentIndex === -1 && subStreams.length > 0) {
                        nextIndex = subStreams[0].Index;
                        displayMessage = `Subtitles: ${subStreams[0].DisplayTitle || subStreams[0].Language || 'Track 1'}`;
                    } else {
                        for (let i = 0; i < subStreams.length; i++) {
                            if (subStreams[i].Index === currentIndex) {
                                if (i < subStreams.length - 1) {
                                    nextIndex = subStreams[i + 1].Index;
                                    displayMessage = `Subtitles: ${subStreams[i + 1].DisplayTitle || subStreams[i + 1].Language || `Track ${i + 2}`}`;
                                }
                                break;
                            }
                        }
                    }

                    console.log('[JellyfinWebPatch] Switching to subtitle track via playbackManager:', nextIndex);
                    playbackManager.setSubtitleStreamIndex(nextIndex, activePlayer);

                    if (window.jmpNative && window.jmpNative.mpvCommand) {
                        window.jmpNative.mpvCommand(`show-text "${displayMessage}" 2000`);
                    }
                } else {
                    console.log('[JellyfinWebPatch] Subtitle track change unavailable');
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
            console.log(`[JellyfinWebPatch] Wheel event: deltaX=${e.deltaX}, deltaY=${e.deltaY}`);
            // Check if there's horizontal scrolling (deltaX more prominent than deltaY)
            if (Math.abs(e.deltaX) > Math.abs(e.deltaY) && Math.abs(e.deltaX) == 1) {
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

                // Use mpv command for seeking with OSD
                const seekAmount = e.deltaX > 0 ? 3 : -3;
                console.log('[JellyfinWebPatch] Horizontal wheel: seek', seekAmount > 0 ? '+3s' : '-3s');
                
                if (window.jmpNative && window.jmpNative.mpvCommand) {
                    window.jmpNative.mpvCommand(`osd-msg-bar seek ${seekAmount}`);
                }
            }
        }, {passive: false, capture: true}); // Prevent default scrolling

        console.log('[JellyfinWebPatch] Horizontal mouse wheel support installed');
    };

    // ========================================
    // 5. Add mouse back/forward buttons for chapter navigation
    // ========================================
    
    const setupMouseButtonShortcuts = () => {
        // Add listeners for all mouse events to debug
        ['mousedown', 'mouseup', 'click', 'auxclick'].forEach(eventType => {
            document.addEventListener(eventType, (e) => {
                if (e.button > 2) {
                    console.log(`[JellyfinWebPatch] ${eventType} button=${e.button}`);
                }
            }, true);
        });
        
        // Use mouseup for chapter navigation
        document.addEventListener('mouseup', (e) => {
            // button 3 = Back (X1), button 4 = Forward (X2)
            if (e.button !== 3 && e.button !== 4) {
                return;
            }

            const player = window._mpvVideoPlayerInstance;
            if (!player || !player._core) {
                console.log('[JellyfinWebPatch] Mouse button: no active player');
                return;
            }

            e.preventDefault();
            e.stopPropagation();

            // Use mpvCommand to change chapter
            if (e.button === 3) {
                // Back button -> previous chapter
                console.log('[JellyfinWebPatch] Mouse back button (3): previous chapter');
                if (window.jmpNative && window.jmpNative.mpvCommand) {
                    window.jmpNative.mpvCommand('add chapter -1');
                }
            } else if (e.button === 4) {
                // Forward button -> next chapter
                console.log('[JellyfinWebPatch] Mouse forward button (4): next chapter');
                if (window.jmpNative && window.jmpNative.mpvCommand) {
                    window.jmpNative.mpvCommand('add chapter 1');
                }
            }
        }, true); // Use capture phase

        console.log('[JellyfinWebPatch] Mouse back/forward button shortcuts installed');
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
            setupMouseButtonShortcuts();
        });
    } else {
        setupKeyboardShortcuts();
        setupMouseWheelShortcuts();
        setupMouseButtonShortcuts();
    }

    console.log('[JellyfinWebPatch] All patches installed successfully');
})();
