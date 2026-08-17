import { mediaTypeFromUrl } from './media-type'

describe('mediaTypeFromUrl', () => {
  it('classifies jpg as IMAGE and mp4 as VIDEO', () => {
    expect(mediaTypeFromUrl('https://cdn.example.com/image.jpg')).toBe('IMAGE')
    expect(mediaTypeFromUrl('x.mp4')).toBe('VIDEO')
    expect(mediaTypeFromUrl('x.MOV')).toBe('VIDEO')
  })
})
